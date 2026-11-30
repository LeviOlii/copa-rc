import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronRight, Newspaper, ShieldCheck, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useModel } from '@/app/providers/ChampionshipProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/StateViews';
import {
  feedQuota,
  filterFeed,
  sortFeed,
  type ChampionshipModel,
  type FeedPost,
} from '@/domain';
import { formatPostDate } from '@/lib/format';
import { SpectatorPostArtwork } from './SpectatorPostArtwork';
import { POST_KINDS } from './spectator-content';
import styles from './SpectatorFeedPage.module.css';

/** Quantas publicações aparecem por vez; "Mostrar mais" acrescenta outro lote. */
const PAGE_SIZE = 8;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Feed das equipes. Responde à tarefa "encontrar as publicações de uma equipe
 * durante a terceira etapa": filtros de equipe e de etapa combináveis, resultado
 * contado, estado vazio explicado e a regra de 4 publicações por equipe e etapa
 * à vista. Lê as publicações do mesmo modelo das demais telas, então só mostra o
 * que já existe no momento escolhido para o campeonato.
 *
 * O topo é enxuto de propósito (título, um aviso de uma linha e os filtros) para
 * a primeira publicação aparecer logo; o que explica uma regra fica junto da
 * coisa que ela explica (a regra de 4 publicações, no quadro de limite).
 */
export function SpectatorFeedPage() {
  const model = useModel();
  const { championship } = model;
  const { feed, rules } = championship;

  const [teamId, setTeamId] = useState<string | null>(null);
  const [selectedRaceId, setSelectedRaceId] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);

  // Só etapas que já começaram têm feed; a lista acompanha o momento do campeonato.
  const openRaces = useMemo(
    () =>
      championship.races
        .filter((race) => race.status !== 'scheduled')
        .sort((a, b) => a.round - b.round),
    [championship.races],
  );
  // Trocar de momento pode tirar do ar a etapa escolhida: volta a "todas".
  const raceId = openRaces.some((race) => race.id === selectedRaceId) ? selectedRaceId : null;

  const team = teamId ? model.teamsById.get(teamId) : undefined;
  const race = raceId ? model.racesById.get(raceId) : undefined;
  const filtered = useMemo(
    () => sortFeed(filterFeed(feed, { teamId, raceId })),
    [feed, teamId, raceId],
  );
  const shown = filtered.slice(0, visible);
  const remaining = filtered.length - shown.length;
  const filtering = Boolean(team || race);

  const chooseTeam = (id: string | null) => {
    setTeamId(id);
    setVisible(PAGE_SIZE);
  };
  const chooseRace = (id: string | null) => {
    setSelectedRaceId(id);
    setVisible(PAGE_SIZE);
  };
  const clearFilters = () => {
    chooseTeam(null);
    chooseRace(null);
  };

  const quotaRaces = race ? [race] : openRaces;

  return (
    <>
      <PageHeader eyebrow="Bastidores do campeonato" title="Feed das equipes" />

      <p className={styles.notice}>
        <strong>Conteúdo de demonstração</strong> Publicações e ilustrações fictícias, não enviadas pelas equipes.
      </p>

      <section className={styles.filters} aria-label="Filtros do feed">
        <div className={styles.filterGroup}>
          <p className={styles.filterLabel} id="feed-filter-team">
            Equipe
          </p>
          <ScrollRow labelledBy="feed-filter-team" moreLabel="Ver mais equipes">
            <Chip active={!team} ariaLabel="Todas as equipes" onClick={() => chooseTeam(null)}>
              Todas
            </Chip>
            {championship.teams.map((t) => (
              <Chip key={t.id} active={teamId === t.id} onClick={() => chooseTeam(t.id)}>
                <span className={styles.swatch} style={{ backgroundColor: t.color }} aria-hidden="true" />
                {t.name}
              </Chip>
            ))}
          </ScrollRow>
        </div>

        <div className={styles.filterGroup}>
          <p className={styles.filterLabel} id="feed-filter-race">
            Etapa
          </p>
          <div className={`${styles.chips} ${styles.chipsWrap}`} role="group" aria-labelledby="feed-filter-race">
            <Chip active={!race} ariaLabel="Todas as etapas" onClick={() => chooseRace(null)}>
              Todas
            </Chip>
            {openRaces.map((r) => (
              <Chip
                key={r.id}
                active={raceId === r.id}
                ariaLabel={`Etapa ${r.round}`}
                number
                onClick={() => chooseRace(r.id)}
              >
                {r.round}
              </Chip>
            ))}
          </div>
        </div>

        {filtering && (
          <div className={styles.clearRow}>
            <Button variant="secondary" size="small" icon={<X size={16} aria-hidden="true" />} onClick={clearFilters}>
              Limpar filtros
            </Button>
          </div>
        )}
      </section>

      {team && (
        <section className={styles.quota} aria-labelledby="feed-quota-title">
          <h2 className={styles.quotaTitle} id="feed-quota-title">
            <ShieldCheck size={16} aria-hidden="true" />
            Limite de publicações · {team.name}
          </h2>
          <p className={styles.quotaRule}>Cada equipe pode publicar até {rules.maxPostsPerTeamPerRace} vezes por etapa.</p>
          <ul className={styles.quotaList}>
            {quotaRaces.map((r) => {
              const quota = feedQuota(feed, team.id, r.id, rules);
              return (
                <li className={styles.quotaItem} key={r.id} data-full={quota.full || undefined}>
                  <span>Etapa {r.round}</span>
                  <span className={styles.pips} aria-hidden="true">
                    {Array.from({ length: quota.max }, (_, i) => (
                      <span className={i < quota.count ? styles.pipOn : styles.pip} key={i} />
                    ))}
                  </span>
                  <strong>
                    {quota.count} de {quota.max}
                  </strong>
                  {quota.full && <span className={styles.quotaFull}>limite atingido</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="feed-list-title" className={styles.timeline}>
        {/* O título da lista existe para leitores de tela; para quem vê, a linha de resumo já diz o que há abaixo. */}
        <h2 className="sr-only" id="feed-list-title">
          Publicações
        </h2>
        <p className={styles.summary} role="status">
          {summaryText({ total: filtered.length, shown: shown.length, team: team?.name, round: race?.round })}
        </p>

        {filtered.length === 0 ? (
          <Card>
            <EmptyState
              icon={Newspaper}
              title={filtering ? 'Nenhuma publicação com esses filtros' : 'Ainda não há publicações'}
              message={emptyMessage({ filtering, team: team?.name, round: race?.round })}
              action={
                team && race ? (
                  <Button variant="primary" onClick={() => chooseRace(null)}>
                    Ver todas as etapas de {team.name}
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : (
          <>
            <ul className={styles.posts}>
              {shown.map((post) => (
                <li key={post.id}>
                  <PostCard post={post} model={model} showRaceName={!race} />
                </li>
              ))}
            </ul>
            {remaining > 0 && (
              <Button className={styles.more} onClick={() => setVisible((n) => n + PAGE_SIZE)}>
                Mostrar mais publicações ({remaining})
              </Button>
            )}
          </>
        )}
      </section>
    </>
  );
}

/** Botão de filtro: o item escolhido leva um "ok" além da cor, para o estado não depender só dela. */
function Chip({
  active,
  onClick,
  ariaLabel,
  number,
  children,
}: {
  active: boolean;
  onClick: () => void;
  /** Nome completo quando o texto visível é curto ("3" para "Etapa 3"). */
  ariaLabel?: string;
  /** Chip só com número: largura mínima do alvo de toque. */
  number?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`${active ? styles.chipActive : styles.chip} ${number ? styles.chipNumber : ''}`}
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {active && <Check size={16} strokeWidth={3} aria-hidden="true" />}
      {children}
    </button>
  );
}

/**
 * Linha de botões que rola de lado. Quando há mais opções fora da tela, um botão com
 * seta diz isso e leva até elas: ninguém precisa adivinhar que dá para deslizar.
 */
function ScrollRow({ labelledBy, moreLabel, children }: { labelledBy: string; moreLabel: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setHasMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, []);

  return (
    <div className={styles.scrollWrap}>
      <div ref={ref} className={`${styles.chips} ${styles.chipsScroll}`} role="group" aria-labelledby={labelledBy}>
        {children}
      </div>
      {hasMore && (
        <button
          type="button"
          className={styles.scrollMore}
          aria-label={moreLabel}
          onClick={() => ref.current?.scrollBy({ left: 180, behavior: reduceMotion ? 'auto' : 'smooth' })}
        >
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Uma publicação: equipe, etapa, tipo, data e hora (quando existem), texto e pilotos citados.
 * O nome do GP só aparece quando a lista não está filtrada por etapa: com a etapa escolhida
 * ele já está nos botões e no resumo.
 */
function PostCard({ post, model, showRaceName }: { post: FeedPost; model: ChampionshipModel; showRaceName: boolean }) {
  const team = model.teamsById.get(post.teamId);
  const race = model.racesById.get(post.raceId);
  if (!team || !race) return null;
  const kind = POST_KINDS[post.kind];
  const KindIcon = kind.icon;
  const when = formatPostDate(post.publishedAt);
  const pilotNames = (post.pilotIds ?? [])
    .map((id) => model.pilotsById.get(id)?.name)
    .filter((name): name is string => Boolean(name));
  const titleId = `post-title-${post.id}`;
  return (
    <Card as="article" flush className={styles.post} aria-labelledby={titleId}>
      <SpectatorPostArtwork team={team} description={post.imageAlt} kind={post.kind} />
      <div className={styles.postBody}>
        <div className={styles.postMeta}>
          <span className={styles.swatch} style={{ backgroundColor: team.color }} aria-hidden="true" />
          <strong>{team.name}</strong>
          <span aria-hidden="true">·</span>
          <span>
            Etapa {race.round}
            {showRaceName && ` · ${race.name}`}
          </span>
        </div>
        <div className={styles.postTags}>
          <Badge tone="soft">
            <KindIcon size={12} aria-hidden="true" />
            {kind.label}
          </Badge>
          {post.isDemo && <Badge tone="data">Demonstração</Badge>}
          {when && post.publishedAt && (
            <time className={styles.when} dateTime={post.publishedAt}>
              {when}
            </time>
          )}
        </div>
        <h3 id={titleId}>{post.title}</h3>
        <p>{post.text}</p>
        {pilotNames.length > 0 && (
          <p className={styles.pilots}>
            <span className={styles.pilotsLabel}>Pilotos citados:</span> {pilotNames.join(', ')}
          </p>
        )}
      </div>
    </Card>
  );
}

function summaryText(args: { total: number; shown: number; team?: string; round?: number }): string {
  const { total, shown, team, round } = args;
  const scope = [team, round ? `etapa ${round}` : null].filter(Boolean).join(' · ');
  const count =
    total > shown ? `Mostrando ${shown} de ${total} publicações` : plural(total, 'publicação', 'publicações');
  return scope ? `${count} · ${scope}` : count;
}

function emptyMessage(args: { filtering: boolean; team?: string; round?: number }): string {
  const { filtering, team, round } = args;
  if (!filtering) return 'Quando as equipes publicarem, as novidades aparecem aqui.';
  if (team && round) return `${team} não tem publicações na etapa ${round}. Veja as outras etapas ou limpe os filtros.`;
  if (team) return `${team} ainda não publicou no feed.`;
  return `Ninguém publicou na etapa ${round} até agora.`;
}
