"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Users,
  Pencil,
  Check,
  Trophy,
  TrendingUp,
  Activity,
  Award,
  History as HistoryIcon,
} from "lucide-react";
import { useGameStore } from "@/store/gameStore";
import { GlassCard, Stat, Badge, Button, BallDot } from "@/components/ui";
import { formatMoney } from "@/lib/utils";
import { computePlayerProfile, playerIdentityKey, uniqueHistoryPlayers } from "@/lib/analytics";
import type { Player } from "@/types";

function PlayerInner() {
  const router = useRouter();
  const params = useSearchParams();
  const livePlayers = useGameStore((s) => s.players);
  const frames = useGameStore((s) => s.frames);
  const history = useGameStore((s) => s.history);
  const session = useGameStore((s) => s.session);
  const renamePlayer = useGameStore((s) => s.renamePlayer);

  // Build unified roster: active session players first, plus historical players not in live roster.
  const roster = useMemo<Array<{ key: string; player: Player; isLive: boolean }>>(() => {
    const seen = new Set<string>();
    const list: Array<{ key: string; player: Player; isLive: boolean }> = [];
    for (const p of livePlayers) {
      const key = playerIdentityKey(p);
      seen.add(key);
      list.push({ key, player: p, isLive: true });
    }
    for (const entry of uniqueHistoryPlayers(history)) {
      if (!seen.has(entry.key)) {
        seen.add(entry.key);
        list.push({ key: entry.key, player: entry.player, isLive: false });
      }
    }
    return list;
  }, [livePlayers, history]);

  const queryId = params.get("id");
  const [selectedId, setSelectedId] = useState<string | null>(queryId);

  useEffect(() => {
    if (queryId) setSelectedId(queryId);
  }, [queryId]);

  const activeEntry =
    roster.find((r) => r.player.id === selectedId || r.key === selectedId) ?? roster[0];
  const player = activeEntry?.player;

  const profile = useMemo(() => {
    if (!player) return null;
    return computePlayerProfile(player, frames, history, !!session);
  }, [player, frames, history, session]);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(player?.nickname ?? "");

  const switchPlayer = (targetId: string) => {
    const entry = roster.find((x) => x.player.id === targetId || x.key === targetId);
    if (!entry) return;
    setSelectedId(entry.player.id);
    setName(entry.player.nickname);
    setEditing(false);
    router.replace(`/player?id=${encodeURIComponent(entry.player.id)}`, { scroll: false });
  };

  if (!player) {
    return (
      <GlassCard className="flex flex-col items-center gap-3 p-10 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Users size={24} />
        </span>
        <p className="text-sm text-muted-foreground">No players yet. Start a session to add players.</p>
        <Link href="/setup">
          <Button size="sm">New session</Button>
        </Link>
      </GlassCard>
    );
  }

  const accomplishments = [
    { icon: Trophy, label: "Frames won", value: profile?.framesWon ?? 0 },
    { icon: TrendingUp, label: "Best break", value: profile?.bestBreak ?? 0 },
    { icon: Activity, label: "Frames played", value: profile?.framesPlayed ?? 0 },
    { icon: Award, label: "Sessions", value: profile?.sessions ?? 0 },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Player selector */}
      {roster.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select player">
          {roster.map((entry) => {
            const selected = entry.player.id === player.id;
            return (
              <button
                key={entry.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => switchPlayer(entry.player.id)}
                className={`flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors active:brightness-95 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer ${
                  selected
                    ? "border-primary/40 bg-primary/10 text-primary font-bold"
                    : "border-white/10 bg-white/5 text-muted-foreground hover:text-foreground"
                }`}
              >
                <BallDot color={entry.player.color} size={8} />
                {entry.player.nickname}
              </button>
            );
          })}
        </div>
      )}

      {/* Profile header */}
      <GlassCard glow="emerald" className="flex flex-col gap-4 p-6">
        <div className="flex items-center gap-4">
          <BallDot color={player.color} size={56} />
          <div className="flex-1 min-w-0">
            {editing && activeEntry?.isLive ? (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = name.trim();
                  if (trimmed) renamePlayer(player.id, trimmed);
                  setEditing(false);
                }}
              >
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 w-full rounded-xl bg-white/5 px-3 text-lg font-bold outline-none focus:ring-2 focus:ring-primary/60"
                />
                <Button size="icon" type="submit" aria-label="Save name">
                  <Check size={16} />
                </Button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="truncate text-2xl font-bold">{player.nickname}</h2>
                {activeEntry?.isLive && (
                  <button
                    type="button"
                    onClick={() => {
                      setName(player.nickname);
                      setEditing(true);
                    }}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-white/10 hover:text-foreground cursor-pointer"
                    aria-label="Edit name"
                  >
                    <Pencil size={15} />
                  </button>
                )}
              </div>
            )}
          </div>
          <Badge variant="gold">
            <Trophy size={11} /> {profile?.framesWon ?? 0} wins
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat
            label="Win rate"
            value={profile && profile.framesPlayed > 0 ? Math.round((profile.framesWon / profile.framesPlayed) * 100) : 0}
            suffix="%"
          />
          <Stat label="Money" value={profile?.money ?? 0} prefix="฿" variant="money" />
          <Stat label="Earned" value={profile?.earned ?? 0} prefix="฿" variant="money" />
          <Stat label="Lost" value={profile?.lost ?? 0} prefix="฿" variant="default" />
        </div>
      </GlassCard>

      {/* Key numbers */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {accomplishments.map((a, i) => (
          <GlassCard key={i} className="p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
              <a.icon size={14} className="text-primary" />
              {a.label}
            </div>
            <div className="text-2xl font-bold tabular-nums">{a.value}</div>
          </GlassCard>
        ))}
      </div>

      {/* Per-frame detail */}
      <GlassCard className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <HistoryIcon size={16} className="text-primary" /> Recent frames
        </h3>
        {!profile || profile.recentFrames.length === 0 ? (
          <p className="text-sm text-muted-foreground">No completed frames for this player yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {profile.recentFrames.map((f) => (
              <div key={f.id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
                <span className="text-xs text-muted-foreground">
                  {new Date(f.startedAt).toLocaleDateString("en", { month: "short", day: "numeric" })}
                </span>
                <Badge variant={f.mode === "points" ? "default" : "gold"} className="hidden sm:inline-flex">
                  {f.mode === "points" ? "Pts" : "Balls"}
                </Badge>
                <span className="flex-1 text-sm font-semibold tabular-nums">{f.score}</span>
                {f.won && <Trophy size={14} className="text-gold" />}
                {f.money !== undefined && f.money !== 0 && (
                  <span className={`text-xs font-semibold tabular-nums ${f.money > 0 ? "text-primary" : "text-destructive"}`}>
                    {f.money > 0 ? "+" : ""}
                    {formatMoney(f.money)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}

export default function PlayerPage() {
  return (
    <div className="flex flex-col gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="flex items-center gap-2 text-3xl font-bold">
          <Users size={26} className="text-primary" /> Player profile
        </h1>
        <p className="text-sm text-muted-foreground">Select a player to view their record</p>
      </motion.div>
      <Suspense fallback={<GlassCard className="p-10 text-center text-sm text-muted-foreground">Loading player…</GlassCard>}>
        <PlayerInner />
      </Suspense>
    </div>
  );
}
