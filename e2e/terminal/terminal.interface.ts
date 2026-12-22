export interface Terminal {
    waitFor: (text: string, timeout?: number) => Promise<void>;
    send: (keys: string) => void;
    waitForExit: () => Promise<number | null>;
    stop: () => void;
    readOutput: () => string;
}
