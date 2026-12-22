export function isCancel(error: unknown): boolean {
    // True when the user pressed Ctrl+C
    return error instanceof Error && error.name === 'ExitPromptError';
}

export function printMessage(message: string): void {
    console.log(`\n${message}\n`);
}
