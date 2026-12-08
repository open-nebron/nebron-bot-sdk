export type ButtonStyleName = 'Primary' | 'Secondary' | 'Danger' | 'Link';
export type ButtonStyleCode = 1 | 2 | 4 | 5;
export type ButtonStyle = ButtonStyleName | ButtonStyleCode;

export interface ButtonData {
  type: 2;
  customId?: string;
  label: string;
  style: ButtonStyleName | ButtonStyleCode;
  url?: string;
  disabled?: boolean;
}

export class ButtonBuilder {
  private readonly data: Partial<ButtonData> = {
    type: 2,
    style: 'Primary',
  };

  setCustomId(customId: string): this {
    this.data.customId = customId;
    return this;
  }

  setLabel(label: string): this {
    this.data.label = label;
    return this;
  }

  setStyle(style: ButtonStyle): this {
    this.data.style = style;
    return this;
  }

  setURL(url: string): this {
    this.data.url = url;
    this.data.style = 'Link';
    return this;
  }

  setDisabled(disabled: boolean = true): this {
    this.data.disabled = disabled;
    return this;
  }

  toJSON(): ButtonData {
    if (!this.data.label) {
      throw new Error('ButtonBuilder requires a label');
    }
    const isLink = this.data.style === 'Link' || this.data.style === 5;
    if (isLink && !this.data.url) {
      throw new Error('Link ButtonBuilder requires a URL');
    }
    if (!isLink && !this.data.customId) {
      throw new Error('Interactive ButtonBuilder requires a customId');
    }
    return {
      type: 2,
      label: this.data.label,
      style: this.data.style ?? 'Primary',
      ...(this.data.customId ? { customId: this.data.customId } : {}),
      ...(this.data.url ? { url: this.data.url } : {}),
      ...(this.data.disabled !== undefined ? { disabled: this.data.disabled } : {}),
    };
  }
}

export const ButtonStyle = {
  Primary: 'Primary',
  Secondary: 'Secondary',
  Danger: 'Danger',
  Link: 'Link',
} as const;
