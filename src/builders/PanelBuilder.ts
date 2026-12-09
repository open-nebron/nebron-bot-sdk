import type { ClickableBuilder, ClickableData } from './ClickableBuilder.js';
import type { DropdownBuilder, DropdownData } from './DropdownBuilder.js';

export type AnyPanelItemBuilder<T> = { toJSON(): T } | T;
export type PanelItemData = ClickableData | DropdownData;

export interface PanelData<T = PanelItemData> {
  type: 'panel';
  components: T[];
}

/**
 * Container builder for interactive clickables and dropdowns on a Nebron message.
 */
export class PanelBuilder<T = PanelItemData> {
  private components: T[] = [];

  addClickable(
    ...items: Array<
      ClickableBuilder | ClickableData | Array<ClickableBuilder | ClickableData>
    >
  ): this {
    return this.addComponents(...(items as Array<AnyPanelItemBuilder<T>>));
  }

  addDropdown(
    ...items: Array<DropdownBuilder | DropdownData | Array<DropdownBuilder | DropdownData>>
  ): this {
    return this.addComponents(...(items as Array<AnyPanelItemBuilder<T>>));
  }

  addComponents(
    ...items: Array<AnyPanelItemBuilder<T> | Array<AnyPanelItemBuilder<T>>>
  ): this {
    for (const item of items.flat()) {
      const json =
        item && typeof (item as { toJSON?: () => T }).toJSON === 'function'
          ? (item as { toJSON(): T }).toJSON()
          : (item as T);
      this.components.push(json);
    }
    return this;
  }

  setComponents(
    ...items: Array<AnyPanelItemBuilder<T> | Array<AnyPanelItemBuilder<T>>>
  ): this {
    this.components = [];
    return this.addComponents(...items);
  }

  toJSON(): PanelData<T> {
    return {
      type: 'panel',
      components: [...this.components],
    };
  }
}

export type AnyComponentBuilder<T> = AnyPanelItemBuilder<T>;
export type MessageComponentData = PanelItemData;
export type ActionRowData<T = PanelItemData> = PanelData<T>;
export const ActionRowBuilder = PanelBuilder;
