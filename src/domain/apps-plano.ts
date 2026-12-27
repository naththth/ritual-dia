// De onde vem o plano do profissional. A orientação de cada aplicativo diz como tirar o plano de lá; a escolha, somada, mostra que integração vale buscar.
import type { AreaAcomp } from '../db/types';

export interface AppDePlano { id: string; nome: string; dica: string }
const ARQUIVO: AppDePlano = { id: 'arquivo', nome: 'PDF, foto ou mensagem', dica: 'Envie o arquivo, uma foto do papel ou os prints da conversa.' };
const OUTRO: AppDePlano = { id: 'outro', nome: 'Outro aplicativo', dica: 'Veja se ele exporta em PDF. Se não, tire prints do plano inteiro, na ordem.' };

/** Só o que foi conferido na ajuda de cada aplicativo em 27/12/2026: nada de prometer botão que não existe. */
export const APPS_DE_PLANO: Record<AreaAcomp, AppDePlano[]> = {
  dieta: [
    { id: 'dietbox', nome: 'Dietbox', dica: 'O Dietbox gera o plano em PDF. Se você não recebeu o arquivo, peça ao seu nutricionista ou tire prints do plano no aplicativo.' },
    { id: 'webdiet', nome: 'WebDiet', dica: 'O WebDiet gera o plano em PDF. Se você não recebeu o arquivo, peça ao seu nutricionista ou tire prints do plano no aplicativo.' },
    { id: 'nutrium', nome: 'Nutrium', dica: 'O Nutrium gera o plano em PDF. Se você não recebeu o arquivo, peça ao seu nutricionista ou tire prints do plano no aplicativo.' },
    OUTRO, ARQUIVO
  ],
  treino: [
    { id: 'mfit', nome: 'MFIT', dica: 'Abra cada treino no MFIT e tire prints que mostrem exercícios, séries, repetições e cargas.' },
    { id: 'tecnofit', nome: 'Tecnofit', dica: 'Abra cada treino no Tecnofit e tire prints que mostrem exercícios, séries, repetições e cargas.' },
    { id: 'trainingpeaks', nome: 'TrainingPeaks', dica: 'O calendário entra sozinho por Integrações, em Ajustes. Para trazer os detalhes de cada treino, envie prints.' },
    { id: 'hevy', nome: 'Hevy', dica: 'Os treinos feitos entram sozinhos por Integrações, em Ajustes. Para trazer a ficha, envie prints das rotinas.' },
    OUTRO, ARQUIVO
  ],
  pele: []
};
export const appDePlano = (area: AreaAcomp, id?: string) => APPS_DE_PLANO[area].find((a) => a.id === id);

export const MAX_ARQUIVOS = 10;
/** Os que vão agora e quantos ficaram de fora, para a pessoa saber. */
export function separarArquivos<T>(fs: T[]) { return { vao: fs.slice(0, MAX_ARQUIVOS), sobraram: Math.max(0, fs.length - MAX_ARQUIVOS) }; }

/** O que dizer depois da leitura: quantos entraram, quantos faltam e se há trecho sem ler. */
export function avisoDaLeitura(lidos: number, sobraram: number, texto: string): string {
  const p = [lidos === 1 ? 'Li 1 arquivo.' : `Li ${lidos} arquivos.`];
  if (sobraram) p.push(`${sobraram === 1 ? 'Ficou 1' : `Ficaram ${sobraram}`} de fora, porque o limite é ${MAX_ARQUIVOS} por vez. Envie o que falta: o texto novo entra embaixo.`);
  p.push(texto.includes('[ilegível]') ? 'Alguns trechos não deu para ler e estão marcados com [ilegível]. Complete antes de passar para o app.' : 'Confira o texto abaixo.');
  return p.join(' ');
}
