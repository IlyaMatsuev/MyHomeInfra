export function isCancel(error: unknown): boolean {
    // True when the user pressed Ctrl+C
    return error instanceof Error && error.name === 'ExitPromptError';
}

export function printMessage(message: string): void {
    console.log(`\n${message}\n`);
}

// Reads the comments right above the last line of the text, without the "#"
export function readCommentsAbove(text: string): string {
    const lines = text.split(/\r?\n/).slice(0, -1);
    const firstComment = lines.findLastIndex(line => !line.trim().startsWith('#')) + 1;
    return lines
        .slice(firstComment)
        .map(line => line.trim().replace(/^#+\s?/, ''))
        .join('\n');
}
