interface ConnectionInfo {
  saveData?: boolean;
  effectiveType?: string;
}

/** What the phone tells about its connection. Only Chrome does; iPhones and Firefox say nothing. */
export const connection = () => (navigator as Navigator & { connection?: ConnectionInfo }).connection;
