import type { Model, ModelStatic, Order, WhereOptions } from 'sequelize';
import { Op } from 'sequelize';

type Filter = Record<string, unknown>;

const MONGO_TO_SEQUELIZE_OP: Record<string, symbol> = {
  $gte: Op.gte,
  $gt: Op.gt,
  $lte: Op.lte,
  $lt: Op.lt,
  $ne: Op.ne,
  $in: Op.in,
  $nin: Op.notIn,
  $like: Op.like,
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Date);

const normalizePrimaryId = (value: unknown): number => {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : -1;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : -1;
    }
  }
  return -1;
};

const mapFieldCondition = (field: string, value: unknown): unknown => {
  if (field === 'id' && (typeof value === 'string' || typeof value === 'number')) {
    return normalizePrimaryId(value);
  }

  if (field === 'email' && typeof value === 'string') {
    return value.toLowerCase();
  }

  if (Array.isArray(value)) {
    return { [Op.in]: value };
  }

  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    const symbols = Object.getOwnPropertySymbols(value);
    const hasDollarOps = keys.some((k) => k.startsWith('$'));

    if (!hasDollarOps && symbols.length === 0) {
      return value;
    }

    const opObj: Record<symbol, unknown> = {};
    for (const sym of symbols) {
      opObj[sym] = (value as Record<symbol, unknown>)[sym];
    }

    for (const key of keys) {
      const opVal = value[key];
      if (opVal === undefined) continue;

      if (key === '$exists') {
        if (opVal) {
          opObj[Op.ne] = null;
        } else {
          // Sequelize matches IS NULL when the column value itself is null
          if (keys.length === 1 && symbols.length === 0) return null;
          opObj[Op.is] = null;
        }
        continue;
      }

      if (key === '$regex') {
        opObj[Op.like] = `%${String(opVal)}%`;
        continue;
      }

      const seqOp = MONGO_TO_SEQUELIZE_OP[key];
      if (!seqOp) {
        throw new Error(`Unsupported query operator "${key}" on field "${field}"`);
      }
      opObj[seqOp] = opVal;
    }

    return opObj;
  }

  return value;
};

export const buildWhere = (filter: Filter = {}): WhereOptions => {
  const where: Record<string | symbol, unknown> = {};

  for (const sym of Object.getOwnPropertySymbols(filter)) {
    where[sym] = (filter as Record<symbol, unknown>)[sym];
  }

  for (const [rawKey, rawVal] of Object.entries(filter)) {
    if (rawVal === undefined) continue;

    if (rawKey === '$or') {
      const orClauses = rawVal as Filter[] | undefined;
      if (Array.isArray(orClauses) && orClauses.length > 0) {
        where[Op.or] = orClauses.map((clause) => buildWhere(clause));
      }
      continue;
    }

    if (rawKey === '$and') {
      const andClauses = rawVal as Filter[] | undefined;
      if (Array.isArray(andClauses) && andClauses.length > 0) {
        where[Op.and] = andClauses.map((clause) => buildWhere(clause));
      }
      continue;
    }

    if (rawKey.startsWith('$')) {
      throw new Error(`Unsupported top-level query operator: ${rawKey}`);
    }

    const column = rawKey === '_id' ? 'id' : rawKey;
    where[column] = mapFieldCondition(column, rawVal);
  }

  return where as WhereOptions;
};

export const buildOrder = (sort?: Record<string, 1 | -1>): Order => {
  if (!sort) return [['createdAt', 'DESC']];
  return Object.entries(sort).map(([field, direction]) => [
    field,
    direction === -1 ? 'DESC' : 'ASC',
  ]);
};

export const wrapRecord = <T extends Model>(
  instance: T | null
): (T & { _id: string | number; save: () => Promise<T> }) | null => {
  if (!instance) return null;

  const plain = instance.get({ plain: true }) as Record<string, unknown>;
  const id = plain.id as string | number;

  const wrapped = instance as T & {
    _id: string | number;
    save: () => Promise<T>;
  };

  Object.defineProperty(wrapped, '_id', {
    value: id,
    enumerable: true,
    configurable: true,
  });

  // Must bind before replacing — wrapped and instance are the same object reference.
  const originalSave = instance.save.bind(instance);
  wrapped.save = () => originalSave() as Promise<T>;

  return wrapped;
};

export const wrapRecords = <T extends Model>(
  instances: T[]
): Array<T & { _id: string | number; save: () => Promise<T> }> => {
  return instances.map((row) => wrapRecord(row)!);
};

type QueryBuilder<T extends Model> = {
  sort: (sort: Record<string, 1 | -1>) => QueryBuilder<T>;
  limit: (count: number) => QueryBuilder<T>;
  then: <TResult1, TResult2>(
    onfulfilled?: (value: Array<T & { _id: string | number; save: () => Promise<T> }>) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: unknown) => TResult2 | PromiseLike<TResult2>
  ) => Promise<TResult1 | TResult2>;
};

export const createFindQuery = <T extends Model>(
  model: ModelStatic<T>,
  filter: Filter = {}
): QueryBuilder<T> => {
  let sort: Record<string, 1 | -1> | undefined;
  let limit: number | undefined;

  const execute = async () => {
    const rows = await model.findAll({
      where: buildWhere(filter),
      order: buildOrder(sort),
      ...(limit !== undefined ? { limit } : {}),
    });
    return wrapRecords(rows);
  };

  const builder: QueryBuilder<T> = {
    sort(nextSort) {
      sort = nextSort;
      return builder;
    },
    limit(nextLimit) {
      limit = nextLimit;
      return builder;
    },
    then(onfulfilled, onrejected) {
      return execute().then(onfulfilled, onrejected);
    },
  };

  return builder;
};

type FindOneBuilder<T extends Model> = {
  sort: (sort: Record<string, 1 | -1>) => FindOneBuilder<T>;
  then: <TResult1, TResult2>(
    onfulfilled?: (value: (T & { _id: string | number; save: () => Promise<T> }) | null) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: unknown) => TResult2 | PromiseLike<TResult2>
  ) => Promise<TResult1 | TResult2>;
};

export const createFindOneQuery = <T extends Model>(
  model: ModelStatic<T>,
  filter: Filter = {}
): FindOneBuilder<T> => {
  let sort: Record<string, 1 | -1> | undefined;

  const execute = async () => {
    const row = await model.findOne({
      where: buildWhere(filter),
      order: buildOrder(sort),
    });
    return wrapRecord(row);
  };

  const builder: FindOneBuilder<T> = {
    sort(nextSort) {
      sort = nextSort;
      return builder;
    },
    then(onfulfilled, onrejected) {
      return execute().then(onfulfilled, onrejected);
    },
  };

  return builder;
};

type FindByIdBuilder<T extends Model> = {
  select: (fields: string) => Promise<(T & { _id: string | number; save: () => Promise<T> }) | null>;
  then: <TResult1, TResult2>(
    onfulfilled?: (value: (T & { _id: string | number; save: () => Promise<T> }) | null) => TResult1 | PromiseLike<TResult1>,
    onrejected?: (reason: unknown) => TResult2 | PromiseLike<TResult2>
  ) => Promise<TResult1 | TResult2>;
};

export const createFindByIdQuery = <T extends Model>(
  model: ModelStatic<T>,
  id: string | number,
  excludeFields: string[] = []
): FindByIdBuilder<T> => {
  const safeId = normalizePrimaryId(id);
  const execute = async (extraExclude: string[] = []) => {
    if (safeId <= 0) return null;
    const row = await model.findByPk(safeId, {
      attributes: { exclude: [...excludeFields, ...extraExclude] },
    });
    return wrapRecord(row);
  };

  const builder: FindByIdBuilder<T> = {
    select(fields) {
      const exclude = fields
        .split(' ')
        .filter((field) => field.startsWith('-'))
        .map((field) => field.slice(1));
      return execute(exclude);
    },
    then(onfulfilled, onrejected) {
      return execute().then(onfulfilled, onrejected);
    },
  };

  return builder;
};
