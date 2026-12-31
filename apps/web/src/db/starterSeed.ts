import { runInTransaction, type SqlDriver } from './driver';
import { createAccountsRepo } from './repositories/accountsRepo';
import { createCategoriesRepo } from './repositories/categoriesRepo';
import { createSplitPresetsRepo } from './repositories/splitPresetsRepo';
import type { SplitBucket } from '../domain/split';

export async function seedStarterDefaults(db: SqlDriver): Promise<void> {
  const accounts = createAccountsRepo(db);
  const categories = createCategoriesRepo(db);
  const presets = createSplitPresetsRepo(db);

  const starterCategories = [
    { id: 'cat-food', name: 'Food', icon: 'utensils', kind: 'expense' as const, sort_order: 0 },
    { id: 'cat-transport', name: 'Transport', icon: 'bus', kind: 'expense' as const, sort_order: 1 },
    { id: 'cat-bills', name: 'Bills', icon: 'receipt', kind: 'expense' as const, sort_order: 2 },
    { id: 'cat-shopping', name: 'Shopping', icon: 'bag', kind: 'expense' as const, sort_order: 3 },
    { id: 'cat-health', name: 'Health', icon: 'heart', kind: 'expense' as const, sort_order: 4 },
    { id: 'cat-other', name: 'Other', icon: 'tag', kind: 'expense' as const, sort_order: 5 },
    { id: 'cat-salary', name: 'Salary', icon: 'briefcase', kind: 'income' as const, sort_order: 0 },
    { id: 'cat-extra', name: 'Extra Income', icon: 'wallet', kind: 'income' as const, sort_order: 1 },
  ];

  const starterBuckets: SplitBucket[] = [
    { target: { type: 'budget', category_id: 'cat-food' }, mode: 'percent', value: 5000 },
    { target: { type: 'budget', category_id: 'cat-bills' }, mode: 'percent', value: 3000 },
    { target: { type: 'budget', category_id: 'cat-shopping' }, mode: 'percent', value: 2000 },
  ];

  await runInTransaction(db, async () => {
    await accounts.create(
      {
        id: 'acc-cash',
        name: 'Cash',
        type: 'cash',
        starting_balance: 0,
        essence_color: '#1E3A6E',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
        sheen_color: null,
        reward_config: null,
      },
      { skipUniqueCheck: true },
    );

    for (const cat of starterCategories) {
      await categories.create(cat);
    }

    await presets.create({
      id: 'preset-starter',
      name: '50/30/20',
      buckets: JSON.stringify(starterBuckets),
    });
  });
}
