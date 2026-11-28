export class UnknownDatasetCategoryError extends Error {
  constructor(contractValue: number) {
    super(
      `Unknown dataset category "${contractValue}" returned by DatasetRegistry contract.`,
    );
  }
}
