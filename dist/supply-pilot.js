import { createOfficeRookie, animateOfficeRookie } from './office-rookie.js';

export function createSupplyPilot(parts) {
  return {...createOfficeRookie(parts), type: 'supply-pilot', rosterId: 'supply-pilot'};
}

export const animateSupplyPilot = animateOfficeRookie;
