import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { setScenarioChoice } from '@/lib/demo-scenario';
import { setPendingSimulation } from '@/lib/demo-settings';
import { App } from './App';

const ready = { timeout: 5000 };

beforeEach(() => {
  setPendingSimulation('none');
  setScenarioChoice('auto');
  sessionStorage.clear();
  localStorage.clear();
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  document.head.append(favicon);
});

afterEach(() => {
  cleanup();
  document.querySelector('link[rel="icon"]')?.remove();
});

/**
 * Decisão do grupo: a interface da espectadora não traz textos dizendo que o
 * conteúdo é simulado, fictício ou de demonstração. O selo "Demo" e os avisos
 * continuam nas telas do piloto.
 */
const FORBIDDEN = /simula|fictíc|demonstra|ilustrativ|dados reais|\bDemo\b/i;

/** Texto visível e nomes acessíveis (aria-label e title) da tela e da barra superior. */
function visibleAndAccessibleText(): string[] {
  const parts: string[] = [];
  // Conteúdo da tela, cabeçalhos (barra superior e título da página) e navegação.
  for (const root of document.querySelectorAll('main, header, nav')) {
    parts.push(root.textContent ?? '');
    root.querySelectorAll('[aria-label], [title], img[alt]').forEach((el) => {
      parts.push(el.getAttribute('aria-label') ?? '', el.getAttribute('title') ?? '', el.getAttribute('alt') ?? '');
    });
  }
  return parts.filter(Boolean);
}

const SPECTATOR_SCREENS: ReadonlyArray<[string, string, RegExp]> = [
  ['Início', '#/espectadora', /A corrida, mais fácil de acompanhar/],
  ['Ao Vivo', '#/espectadora/ao-vivo', /^Ao Vivo$/],
  ['Classificação', '#/espectadora/classificacao', /^Classificação$/],
  ['Resultado da etapa', '#/espectadora/etapa/etapa-3', /GP Cajueiro/],
  ['Feed', '#/espectadora/feed', /Feed das equipes/],
  ['Pilotos e equipes', '#/espectadora/pilotos-equipes', /Pilotos e equipes/],
];

describe('a espectadora não vê avisos de simulação, dados fictícios ou demonstração', () => {
  it.each(SPECTATOR_SCREENS)('%s', async (_name, hash, heading) => {
    window.location.hash = hash;
    render(<App />);
    await screen.findByRole('heading', { name: heading }, ready);
    for (const text of visibleAndAccessibleText()) expect(text).not.toMatch(FORBIDDEN);
  });

  it('a barra superior da espectadora não tem o selo "Demo" e o perfil não se diz de demonstração', async () => {
    window.location.hash = '#/espectadora';
    render(<App />);
    await screen.findByRole('heading', { name: /A corrida, mais fácil de acompanhar/ }, ready);
    expect(screen.queryByText('Demo')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Perfil: Mariana Costa, Espectadora/ })).toBeInTheDocument();
  });
});

describe('o piloto continua com o selo e os avisos de demonstração', () => {
  it('mostra o selo "Demo" na barra superior', async () => {
    window.location.hash = '#/piloto';
    render(<App />);
    await screen.findByRole('region', { name: /Resumo de Lucas Ferreira/ }, ready);
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Perfil de demonstração: Lucas Ferreira/ })).toBeInTheDocument();
  });
});
