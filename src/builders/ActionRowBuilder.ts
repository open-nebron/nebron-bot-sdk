import type { ButtonData } from './ButtonBuilder.js';
import type { SelectMenuData } from './SelectMenuBuilder.js';

export type AnyComponentBuilder<T> = { toJSON(): T } | T;
export type MessageComponentData = ButtonData | SelectMenuData;

export interface ActionRowData<T = MessageComponentData> {
  type: 1;
  components: T[];
}

export class ActionRowBuilder<T = MessageComponentData> {
  private components: T[] = [];

  addComponents(...items: Array<AnyComponentBuilder<T> | Array<AnyComponentBuilder<T>>>): this {
    for (const item of items.flat()) {
      const json =
        item && typeof (item as { toJSON?: () => T }).toJSON === 'function'
          ? (item as { toJSON(): T }).toJSON()
          : (item as T);
      this.components.push(json);
    }
    return this;
  }

  setComponents(...items: Array<AnyComponentBuilder<T> | Array<AnyComponentBuilder<T>>>): this {
    this.components = [];
    return this.addComponents(...items);
  }

  toJSON(): ActionRowData<T> {
    return {
      type: 1,
      components: [...this.components],
    };
  }
}
