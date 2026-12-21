export interface MenuItem {
    name: string;
    description?: string;
    run: () => Promise<unknown>;
    // The reason why the item can't be picked
    disabled?: string | false;
    key?: string;
}

export interface Menu {
    message: string;
    items: Array<MenuItem>;
}
