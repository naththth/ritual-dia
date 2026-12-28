export const PLANOS: { nome: string; id?: string; peso: number; dias: number; preco: number; frase: string }[];
export const COMPARA: [string, (string | boolean)[]][];
export const reais: (c: number) => string;
export const comConvite: (c: number, noAno?: boolean) => number;
export const anual: (c: number) => number;
