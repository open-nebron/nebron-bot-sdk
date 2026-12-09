export interface DropdownOptionData {
  label: string;
  value: string;
  description?: string;
}

export interface DropdownData {
  type: 'dropdown';
  id: string;
  placeholder?: string;
  options: DropdownOptionData[];
  disabled?: boolean;
}

/**
 * Fluent builder for interactive dropdown menus inside a PanelBuilder.
 */
export class DropdownBuilder {
  private id = '';
  private placeholder?: string;
  private options: DropdownOptionData[] = [];
  private disabled?: boolean;

  setId(id: string): this {
    this.id = id;
    return this;
  }

  /** @deprecated Use `setId` instead */
  setCustomId(customId: string): this {
    return this.setId(customId);
  }

  setPlaceholder(placeholder: string): this {
    this.placeholder = placeholder;
    return this;
  }

  setDisabled(disabled: boolean = true): this {
    this.disabled = disabled;
    return this;
  }

  addOptions(...opts: Array<DropdownOptionData | DropdownOptionData[]>): this {
    for (const opt of opts.flat()) {
      this.options.push({
        label: opt.label,
        value: opt.value,
        ...(opt.description ? { description: opt.description } : {}),
      });
    }
    return this;
  }

  setOptions(...opts: Array<DropdownOptionData | DropdownOptionData[]>): this {
    this.options = [];
    return this.addOptions(...opts);
  }

  toJSON(): DropdownData {
    if (!this.id) {
      throw new Error('DropdownBuilder requires an id');
    }
    if (this.options.length === 0) {
      throw new Error('DropdownBuilder requires at least one option');
    }
    return {
      type: 'dropdown',
      id: this.id,
      ...(this.placeholder ? { placeholder: this.placeholder } : {}),
      options: this.options.map((o) => ({ ...o })),
      ...(this.disabled !== undefined ? { disabled: this.disabled } : {}),
    };
  }
}

export type SelectMenuOptionData = DropdownOptionData;
export type SelectMenuData = DropdownData;
export const SelectMenuBuilder = DropdownBuilder;
export const StringSelectMenuBuilder = DropdownBuilder;
