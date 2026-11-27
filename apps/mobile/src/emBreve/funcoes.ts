// As funções futuras mostradas como "em breve" (DAT-05; SPEC, seção 7): inventário de equipamento e
// cardápio. `funcao` é o valor fechado do evento `coming_soon_tapped`; `texto` é a chave do arquivo de textos.
import type { PropriedadesDe } from '@campinguim/core/eventos';

export type FuncaoEmBreve = PropriedadesDe<'coming_soon_tapped'>['feature'];

export const FUNCOES_EM_BREVE: readonly { funcao: FuncaoEmBreve; texto: 'inventario' | 'cardapio'; testID: string }[] = [
  { funcao: 'gear_inventory', texto: 'inventario', testID: 'em-breve-inventario' },
  { funcao: 'menu_planner', texto: 'cardapio', testID: 'em-breve-cardapio' },
];
