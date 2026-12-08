export type TextInputStyleName = 'Short' | 'Paragraph' | 'short' | 'paragraph';

export interface TextInputData {
  customId: string;
  label: string;
  style: 'short' | 'paragraph';
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  value?: string;
}

export class TextInputBuilder {
  private readonly data: Partial<TextInputData> = {
    style: 'short',
  };

  setCustomId(customId: string): this {
    this.data.customId = customId;
    return this;
  }

  setLabel(label: string): this {
    this.data.label = label;
    return this;
  }

  setStyle(style: TextInputStyleName | 1 | 2): this {
    this.data.style = style === 'Paragraph' || style === 'paragraph' || style === 2 ? 'paragraph' : 'short';
    return this;
  }

  setPlaceholder(placeholder: string): this {
    this.data.placeholder = placeholder;
    return this;
  }

  setRequired(required: boolean = true): this {
    this.data.required = required;
    return this;
  }

  setMinLength(min: number): this {
    this.data.minLength = min;
    return this;
  }

  setMaxLength(max: number): this {
    this.data.maxLength = max;
    return this;
  }

  setValue(value: string): this {
    this.data.value = value;
    return this;
  }

  toJSON(): TextInputData {
    if (!this.data.customId || !this.data.label) {
      throw new Error('TextInputBuilder requires both customId and label');
    }
    return {
      customId: this.data.customId,
      label: this.data.label,
      style: this.data.style ?? 'short',
      ...(this.data.placeholder ? { placeholder: this.data.placeholder } : {}),
      ...(this.data.required !== undefined ? { required: this.data.required } : {}),
      ...(this.data.minLength !== undefined ? { minLength: this.data.minLength } : {}),
      ...(this.data.maxLength !== undefined ? { maxLength: this.data.maxLength } : {}),
      ...(this.data.value !== undefined ? { value: this.data.value } : {}),
    };
  }
}

export interface ModalData {
  customId: string;
  title: string;
  fields: TextInputData[];
}

export class ModalBuilder {
  private customId = 'modal_default';
  private title = '';
  private fields: TextInputData[] = [];

  setCustomId(customId: string): this {
    this.customId = customId;
    return this;
  }

  setTitle(title: string): this {
    this.title = title;
    return this;
  }

  addTextInput(
    input:
      | TextInputBuilder
      | {
          customId: string;
          label: string;
          style?: TextInputStyleName | 1 | 2;
          placeholder?: string;
          required?: boolean;
          minLength?: number;
          maxLength?: number;
          value?: string;
        }
  ): this {
    if (input instanceof TextInputBuilder) {
      this.fields.push(input.toJSON());
    } else {
      const b = new TextInputBuilder().setCustomId(input.customId).setLabel(input.label);
      if (input.style !== undefined) b.setStyle(input.style);
      if (input.placeholder !== undefined) b.setPlaceholder(input.placeholder);
      if (input.required !== undefined) b.setRequired(input.required);
      if (input.minLength !== undefined) b.setMinLength(input.minLength);
      if (input.maxLength !== undefined) b.setMaxLength(input.maxLength);
      if (input.value !== undefined) b.setValue(input.value);
      this.fields.push(b.toJSON());
    }
    return this;
  }

  toJSON(): ModalData {
    if (!this.title) {
      throw new Error('ModalBuilder requires a title');
    }
    if (this.fields.length === 0) {
      throw new Error('ModalBuilder requires at least one text input');
    }
    return {
      customId: this.customId,
      title: this.title,
      fields: this.fields.map((f) => ({ ...f })),
    };
  }
}
