// magpie's sign-in server, devin CLI lookup and on-disk caches need a local
// machine. Its file reads and writes are already written to survive a failure.
export const unavailable = (name: string) => (..._args: unknown[]): never => {
  throw new Error(`${name} is not available in a Floway plugin`);
};
