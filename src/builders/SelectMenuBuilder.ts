export interface SelectMenuOptionData {
  label: string;
  value: string;
  description?: string;
}

export interface SelectMenuData {
  type: 3;
  customId: string;
  placeholder?: string;
  options: SelectMenuOptionData[];
  disabled?: boolean;
}

export class SelectMenuBuilder {
  private customId = '';
  private placeholder?: string;
  private options: SelectMenuOptionData[] = [];
  private disabled?: boolean;

  setCustomId(customId: string): this {
    this.customId = customId;
    return this;
  }

  setPlaceholder(placeholder: string): this {
    this.placeholder = placeholder;
    return this;
  }

  setDisabled(disabled: boolean = true): this {
    this.disabled = disabled;
    return this;
  }

  addOptions(...opts: Array<SelectMenuOptionData | SelectMenuOptionData[]>): this {
    for (const opt of opts.flat()) {
      this.options.push({
        label: opt.label,
        value: opt.value,
        ...(opt.description ? { description: opt.description } : {}),
      });
    }
    return this;
  }

  setOptions(...opts: Array<SelectMenuOptionData | SelectMenuOptionData[]>): this {
    this.options = [];
    return this.addOptions(...opts);
  }

  toJSON(): SelectMenuData {
    if (!this.customId) {
      throw new Error('SelectMenuBuilder requires a customId');
    }
    if (this.options.length === 0) {
      throw new Error('SelectMenuBuilder requires at least one option');
    }
    return {
      type: 3,
      customId: this.customId,
      ...(this.placeholder ? { placeholder: this.placeholder } : {}),
      options: this.options.map((o) => ({ ...o })),
      ...(this.disabled !== undefined ? { disabled: this.disabled } : {}),
    };
  }
}

export const StringSelectMenuBuilder = SelectMenuBuilder;
