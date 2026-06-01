import type { Model, ModelStatic, Order, WhereOptions } from 'sequelize';
import { Op } from 'sequelize';

type Filter = Record<string, unknown>;

export const buildWhere = (filter: Filter = {}): WhereOptions => {
  const where: WhereOptions = {};

  if (filter.userId !== undefined) where.userId = filter.userId;
  if (filter.email !== undefined) where.email = String(filter.email).toLowerCase();
  if (filter.mood !== undefined) where.mood = filter.mood;
  if (filter.badge !== undefined) where.badge = filter.badge;
  if (filter.completed !== undefined) where.completed = filter.completed;

  if (filter._id !== undefined) where.id = filter._id;

  const createdAt = filter.createdAt as { $gte?: Date } | undefined;
  if (createdAt?.$gte) {
    where.createdAt = { [Op.gte]: createdAt.$gte };
  }

  const endedAt = filter.endedAt as { $exists?: boolean } | undefined;
  if (endedAt?.$exists) {
    where.endedAt = { [Op.ne]: null };
  }

  const orClauses = filter.$or as Filter[] | undefined;
  if (orClauses?.length) {
    (where as Record<symbol, unknown>)[Op.or] = orClauses.map((clause) => {
      const [field] = Object.keys(clause);
      const condition = clause[field] as { $regex?: string };
      if (condition?.$regex) {
        return { [field]: { [Op.like]: `%${condition.$regex}%` } };
      }
      return clause;
    });
  }

  return where;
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

  wrapped.save = () => instance.save() as Promise<T>;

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
  const execute = async (extraExclude: string[] = []) => {
    const row = await model.findByPk(id, {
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
