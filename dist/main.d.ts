/**
 * Main entry point for the nixpkgs-updater action.
 * Orchestrates the entire update workflow.
 */
export declare function run(): Promise<void>;
/**
 * Handles errors and sets appropriate failure messages.
 *
 * @param error - The error to handle
 */
export declare function handleError(error: unknown): void;
