import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { FhlVerseNotice } from "../components/fhl-verse-notice";
import { DailyDevotionPending } from "../components/route-pending";
import { Shell } from "../components/shell";
import { dailyDevotion } from "../server/daily-devotion";
import type { YouTubeDevotionKey } from "../server/youtube";

const getDailyDevotion = createServerFn({ method: "GET" }).handler(async () => dailyDevotion());

const VIDEOS: ReadonlyArray<{ key: YouTubeDevotionKey; title: string }> = [
  { key: "minute", title: "靈修一分鐘" },
  { key: "storm", title: "2026 穿越信仰風暴" },
  { key: "gleaning", title: "2026 靈命拾穗" },
];

const AUDIOS = [
  { key: "minute", title: "2026 靈修一分鐘" },
  { key: "storm", title: "穿越信仰風暴" },
  { key: "gleaning", title: "靈命拾穗" },
] as const;

export const Route = createFileRoute("/daily-devotion")({
  loader: () => getDailyDevotion(),
  pendingComponent: DailyDevotionPending,
  head: () => ({
    meta: [{ title: "每日靈修 | 屯門前鋒會 幼鋒會" }],
  }),
  component: DailyDevotionPage,
});

function DailyDevotionPage() {
  const { verse, videos, audios } = Route.useLoaderData();

  return (
    <Shell>
      <section className="page">
        <h1 className="page-title">每日靈修</h1>

        <section className="devotion-section" aria-labelledby="devotion-verse">
          <h2 id="devotion-verse">今日經文</h2>
          {verse ? (
            <article className="verse-card is-static devotion-verse">
              {verse.image ? (
                <img src={verse.image} alt="" width={verse.width ?? 640} height={verse.height ?? 640} />
              ) : null}
              {verse.attribution ? <p className="verse-attribution">{verse.attribution}</p> : null}
              {verse.citation ? <p className="verse-cite">{verse.citation}</p> : null}
              {verse.passage ? <p className="verse-passage">{verse.passage}</p> : null}
              {verse.version ? <p className="verse-version">{verse.version}</p> : null}
              {verse.version === "FHL和合本" ? <FhlVerseNotice /> : null}
            </article>
          ) : (
            <p className="empty">暫時未有今日經文。</p>
          )}
        </section>

        <section className="devotion-section" aria-labelledby="devotion-video">
          <h2 id="devotion-video">影片</h2>
          <div className="devotion-list">
            {VIDEOS.map((series) => {
              const video = videos[series.key];
              return (
                <article key={series.key} className="devotion-item">
                  <h3>{series.title}</h3>
                  {video ? (
                    <>
                      <div className="video-frame">
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}`}
                          title={`${series.title}，${video.title}`}
                          loading="lazy"
                          referrerPolicy="strict-origin-when-cross-origin"
                          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
                        />
                      </div>
                      <p>{video.title}</p>
                    </>
                  ) : (
                    <p className="empty">暫時未有這一集。</p>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <section className="devotion-section" aria-labelledby="devotion-audio">
          <h2 id="devotion-audio">廣播</h2>
          <div className="devotion-list">
            {AUDIOS.map((series) => {
              const audio = audios[series.key];
              return (
                <article key={series.key} className="devotion-item">
                  <h3>{series.title}</h3>
                  {audio ? (
                    <>
                      <div className="devotion-audio">
                        <iframe
                          src={audio.playerUrl}
                          title={`${series.title}，${audio.title}`}
                          loading="lazy"
                          allow="autoplay; encrypted-media"
                        />
                      </div>
                      <p>{audio.title}</p>
                    </>
                  ) : (
                    <p className="empty">暫時未有這一集。</p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </section>
    </Shell>
  );
}
