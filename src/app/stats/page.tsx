"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import {
  BarChart3,
  Trophy,
  TrendingUp,
  Award,
  Coins,
  Crown,
  Flame,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Cell,
} from "recharts";
import { useHistory, useGameStore } from "@/store/gameStore";
import { GlassCard, Stat, Badge, BallDot } from "@/components/ui";
import { formatMoney } from "@/lib/utils";
import { aggregateHistoryStats } from "@/lib/analytics";
import { t } from "@/lib/i18n";

const COLORS = {
  primary: "var(--primary)",
  gold: "var(--gold)",
  red: "var(--destructive)",
  blue: "#3b82f6",
  pink: "#ec4899",
  grey: "#8a8f8c",
};

export default function StatsPage() {
  const history = useHistory();
  const locale = useGameStore((s) => s.locale);

  const { rows, sorted, netData, trendData, topWins, bestSingleNet, totalPoints, totalPlayers } =
    useMemo(() => aggregateHistoryStats(history), [history]);

  const trendLines = (sorted.length > 0 ? sorted : []).slice(0, 5);

  const achievements = useMemo(() => {
    const list: Array<{ icon: typeof Crown; label: string; earned: boolean }> = [];
    list.push({ icon: BarChart3, label: "Finish your first game", earned: history.length > 0 });
    list.push({ icon: Crown, label: "Win a game (settle on top)", earned: topWins > 0 });
    list.push({ icon: TrendingUp, label: "Turn an overall profit", earned: rows.some((r) => r.net > 0) });
    list.push({
      icon: Flame,
      label: "Big single-game net",
      earned: bestSingleNet >= 200,
    });
    const balanced = rows.some((r) => r.games >= 2 && Math.abs(r.net) < 50);
    list.push({ icon: Coins, label: "Balanced player (near +0)", earned: balanced });
    return list;
  }, [history, topWins, rows, bestSingleNet]);

  return (
    <div className="flex flex-col gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="flex items-center gap-2 text-3xl font-bold">
          <BarChart3 size={26} className="text-primary" /> {t("stats.title", locale)}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("stats.subtitle", locale)}
        </p>
      </motion.div>

      {history.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass flex flex-col items-center gap-3 p-10 text-center"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
            <BarChart3 size={24} />
          </span>
          <p className="text-sm text-muted-foreground">
            {t("stats.empty", locale)}
          </p>
        </motion.div>
      ) : (
        <>
          {/* Headline stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <GlassCard className="p-4">
              <Stat label={t("stats.gamesPlayed", locale)} value={history.length} />
            </GlassCard>
            <GlassCard className="p-4">
              <Stat label={t("stats.totalPlayers", locale)} value={totalPlayers} />
            </GlassCard>
            <GlassCard className="p-4">
              <Stat label={t("stats.pointsWon", locale)} value={totalPoints} variant="accent" />
            </GlassCard>
            <GlassCard className="p-4">
              <Stat label={t("stats.bestNet", locale)} value={bestSingleNet} prefix="฿" variant="money" />
            </GlassCard>
          </div>

          {/* Leaderboard */}
          <GlassCard glow="gold" className="p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <Trophy size={16} className="text-gold" /> {t("stats.leaderboard", locale)}
            </h3>
            <div className="flex flex-col gap-2">
              {sorted.map((r, i) => (
                <div key={r.key} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
                  <span className={`w-6 text-center font-bold ${i === 0 ? "text-gold" : "text-muted-foreground"}`}>
                    {i + 1}
                  </span>
                  <BallDot color={r.player.color} size={10} />
                  <span className="flex-1 font-medium">{r.player.nickname}</span>
                  <span className="hidden text-xs text-muted-foreground sm:block">
                    {r.wins} win(s) · {r.games} game(s)
                  </span>
                  <span className={`font-semibold tabular-nums ${r.net > 0 ? "text-primary" : r.net < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                    {r.net > 0 ? "+" : ""}
                    {formatMoney(r.net)}
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Net money bar chart */}
          {netData.length > 0 && (
            <GlassCard className="p-5">
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {t("stats.netChart", locale)}
              </h3>
              <p className="mb-3 text-xs text-muted-foreground">Overall profit across all games</p>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={netData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="name" stroke={COLORS.grey} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke={COLORS.grey} fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip
                      cursor={{ fill: "rgba(255,255,255,0.04)" }}
                      contentStyle={{ background: "var(--card-solid, var(--card))", border: "1px solid var(--border)", borderRadius: 14, color: "var(--foreground)", fontSize: 12, boxShadow: "0 8px 24px -4px rgba(0,0,0,0.5)" }}
                    />
                    <Bar dataKey="net" radius={[8, 8, 0, 0]} maxBarSize={36}>
                      {netData.map((d, i) => (
                        <Cell key={i} fill={d.net > 0 ? COLORS.primary : COLORS.red} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {/* Money trend — needs ≥2 games: a single point has no line to draw */}
          {trendData.length > 1 && trendLines.length > 0 && (
            <GlassCard className="p-5">
              <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {locale === "th" ? "แนวโน้มยอดสะสมรายแมตช์" : "Cumulative Balance Trend"}
              </h3>
              <p className="mb-3 text-xs text-muted-foreground">
                Cumulative running net per player (top {trendLines.length} by balance)
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 10, right: 8, left: -14, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="game" stroke={COLORS.grey} fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke={COLORS.grey} fontSize={11} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ background: "var(--card-solid, var(--card))", border: "1px solid var(--border)", borderRadius: 14, color: "var(--foreground)", fontSize: 12, boxShadow: "0 8px 24px -4px rgba(0,0,0,0.5)" }}
                    />
                    {trendLines.map((r, i) => (
                      <Line
                        key={r.key}
                        type="monotone"
                        dataKey={r.key}
                        name={r.player.nickname}
                        stroke={[COLORS.primary, COLORS.gold, COLORS.blue, COLORS.pink, COLORS.red][i % 5]}
                        strokeWidth={2}
                        dot={{ r: 3, fill: [COLORS.primary, COLORS.gold, COLORS.blue, COLORS.pink, COLORS.red][i % 5], strokeWidth: 0 }}
                        activeDot={{ r: 5 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {/* Achievements */}
          <GlassCard className="p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <Award size={16} className="text-gold" /> {t("stats.achievements", locale)}
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {achievements.map((a, i) => (
                <div
                  key={i}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 ${
                    a.earned ? "bg-primary/10 text-foreground" : "bg-white/[0.03] text-muted-foreground"
                  }`}
                >
                  <a.icon size={16} className={a.earned ? "text-gold" : "text-muted-foreground/50"} />
                  <span className="text-sm">{a.label}</span>
                  <span className="ml-auto text-xs">
                    {a.earned ? (
                      <Badge variant="success">unlocked</Badge>
                    ) : (
                      <Badge variant="neutral">locked</Badge>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>
        </>
      )}
    </div>
  );
}