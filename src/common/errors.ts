/** True when the user pressed Ctrl+C in a question or a menu. */
export function isCancel(error: unknown): boolean {
    return error instanceof Error && error.name === 'ExitPromptError';
}
