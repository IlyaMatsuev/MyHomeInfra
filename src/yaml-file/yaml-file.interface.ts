export interface YamlValue {
    value: string;
    comments: string;
}

export interface YamlLocation {
    keys: Array<unknown>;
    node: unknown;
    // Where the last key starts
    position?: number;
}

export interface ChangeOptions {
    // The text of the example file, for the types of the values missing in the changed one
    example?: string;
    list?: boolean;
}
