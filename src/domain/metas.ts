// Metas de calorias e macros pela fórmula de Mifflin-St Jeor, no aparelho. É o cálculo de quem está num plano sem IA.
import type { Profile } from '../db/types';

export interface Metas { kcal: number | null; proteina_g?: number; carbo_g?: number; gordura_g?: number; agua_ml?: number; metodo?: string; observacoes?: string; falta?: string }

/** Gasto do dia fora dos treinos, sobre o gasto de repouso. O treino entra à parte, pelo que foi registrado. */
const ATIVIDADE: Record<NonNullable<Profile['activity']>, number> = { sedentario: 1.2, leve: 1.3, moderado: 1.4, alto: 1.55, muito_alto: 1.7 };
const AJUSTE: Record<NonNullable<Profile['goal']>, number> = { perder_gordura: -0.15, recomposicao: -0.08, ganhar_massa: 0.08, performance: 0, manter: 0 };
const PROTEINA: Record<NonNullable<Profile['goal']>, number> = { perder_gordura: 2, recomposicao: 2, ganhar_massa: 1.8, performance: 1.8, manter: 1.6 };
const mil = (n: number) => Math.round(n).toLocaleString('pt-BR');

export function metasPelaFormula(p: Profile | undefined, treinoKcalDia = 0, ano = new Date().getFullYear()): Metas {
  const falta = [!p?.weightKg && 'peso', !p?.heightCm && 'altura', !p?.birthYear && 'ano de nascimento', !p?.sex && 'sexo biológico'].filter(Boolean) as string[];
  if (falta.length) return { kcal: null, falta: falta.join(', ') };
  const peso = p!.weightKg!, alt = p!.heightCm!, idade = ano - p!.birthYear!;
  if (peso < 30 || peso > 300 || alt < 120 || alt > 230 || idade < 10 || idade > 100) return { kcal: null, falta: 'conferir peso, altura e ano de nascimento, que parecem fora do comum' };
  const imc = peso / (alt / 100) ** 2;
  const repouso = 10 * peso + 6.25 * alt - 5 * idade + (p!.sex === 'M' ? 5 : -161);
  const treino = Math.min(1500, Math.max(0, treinoKcalDia));
  const gasto = repouso * ATIVIDADE[p!.activity ?? 'leve'] + treino;
  const meta = p!.goal ?? 'manter';
  // Sem déficit para menor de idade nem para quem já está abaixo do peso de referência.
  const semDeficit = AJUSTE[meta] < 0 && (idade < 18 || imc < 18.5);
  const ajuste = semDeficit ? 0 : AJUSTE[meta];
  const kcal = Math.round(Math.max(repouso, gasto * (1 + ajuste)) / 10) * 10;
  // Acima do IMC 27, a proteína por quilo usa o peso desse IMC, para a conta não disparar.
  const base = Math.min(peso, 27 * (alt / 100) ** 2);
  const prot = Math.round(base * PROTEINA[meta]);
  const gord = Math.round(Math.max(base * 0.8, (kcal * 0.25) / 9));
  const carbo = Math.max(0, Math.round((kcal - prot * 4 - gord * 9) / 4));
  return {
    kcal, proteina_g: prot, gordura_g: gord, carbo_g: carbo, agua_ml: Math.round((peso * 35) / 100) * 100,
    metodo: `Gasto em repouso de ${mil(repouso)} kcal (fórmula de Mifflin-St Jeor), mais a sua atividade no dia${treino ? ` e ${mil(treino)} kcal por dia de treinos das últimas 4 semanas` : ''}: ${mil(gasto)} kcal.${ajuste ? ` Para o seu objetivo, ${ajuste < 0 ? 'menos' : 'mais'} ${Math.abs(Math.round(ajuste * 100))}%.` : ''}`,
    observacoes: `${semDeficit ? 'O seu objetivo pede comer menos, mas a conta manteve o gasto do dia: reduzir, no seu caso, só com um profissional. ' : ''}É uma estimativa. Com gestação, diabetes, doença renal ou acompanhamento de nutricionista, vale a meta do profissional.`,
    falta: !p!.activity ? 'dizer como é a sua atividade fora dos treinos' : undefined
  };
}
