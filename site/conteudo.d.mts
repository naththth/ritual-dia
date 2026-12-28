export const PLANOS: { nome: string; id?: string; peso: number; dias: number; preco: number; frase: string }[];
export const COMPARA: [string, (string | boolean)[]][];
export const reais: (c: number) => string;
export const comConvite: (c: number, noAno?: boolean, comDesconto?: boolean) => number;
export const FIM_DO_ANUAL: number;
export const anual: (c: number, comDesconto?: boolean) => number;
