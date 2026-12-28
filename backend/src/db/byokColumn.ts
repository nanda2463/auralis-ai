import { DataTypes, type Sequelize } from 'sequelize';

export const BYOK_COLUMN = {
  table: 'ai_providers',
  column: 'verifiedModelId',
  spec: { type: DataTypes.STRING(180), allowNull: true },
};

// Only add the known nullable column. Never rewrite an unexpected column or table.
export async function ensureByokColumn(db: Sequelize) {
  const qi = db.getQueryInterface();
  const { table, column, spec } = BYOK_COLUMN;
  const before = await qi.describeTable(table);
  if (!before[column]) {
    if (Object.keys(before).some(key => key.toLowerCase() === column.toLowerCase())) {
      throw new Error('Unexpected BYOK column casing.');
    }
    try {
      await qi.addColumn(table, column, spec);
    } catch (err) {
      // A second instance may have completed the same migration concurrently.
      if ((err as { original?: { code?: string } }).original?.code !== 'ER_DUP_FIELDNAME') throw err;
    }
  }
  const actual = before[column] || (await qi.describeTable(table))[column];
  if (!actual?.allowNull || !/^varchar\(180\)$/i.test(actual.type)) {
    throw new Error('Expected ai_providers.verifiedModelId to be nullable VARCHAR(180).');
  }
  console.log('Verified ai_providers.verifiedModelId is nullable VARCHAR(180).');
}
