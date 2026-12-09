import { type Address } from 'viem';

const queues = new Map<string, Promise<unknown>>();

export function enqueueForWallet<T>(
  address: Address,
  task: () => Promise<T>,
): Promise<T> {
  const key = address.toLowerCase();
  const previous = queues.get(key) ?? Promise.resolve();
  const result = previous.then(task);
  const tail = result.catch(() => undefined);

  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });

  return result;
}
