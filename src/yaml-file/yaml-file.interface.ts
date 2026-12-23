export interface YamlValue {
    value: string;
    comments: string;
}

export interface YamlLocation {
    keys: Array<unknown>;
    node: unknown;
    lastKeyStart?: number;
}

export interface ChangeOptions {
    example?: string;
    list?: boolean;
}
