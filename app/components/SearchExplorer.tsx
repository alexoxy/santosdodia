"use client";
import { approvedStaticProfileHref } from "../../lib/static-editorial-profile";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  traditionLabel,
  TRADITIONS,
  type Observance,
} from "../../data/observances";
import {
  getObservancesForTopic,
  getPopularTopics,
  parseDiscoveryDate,
  searchDiscoveryTopics,
  topicDescription,
  topicLabel,
  topicPath,
} from "../../data/discovery";
import { validationStatusLabel } from "../../lib/claim-evidence";
import {
  localizedSummary,
  fallbackLanguageLabel,
} from "../../lib/content-locale";
import { yearInTimeZone } from "../../lib/date-context";
import { defaultReadyCalendarCountry } from "../../lib/calendar-publication-readiness";
import {
  displayObservanceName,
  displayPatronages,
} from "../../lib/locale-display";
import { displayObservanceScope } from "../../lib/observance-scope";
import { getFeatureCopy } from "../../lib/feature-copy";
import {
  getPublicObservancesForDate,
  searchPublicObservances,
} from "../../lib/public-observances";
import {
  getExistingProfileId,
  isRuntimePersonProfileEligible,
} from "../../lib/runtime-profile-link";
import TraditionTag from "./TraditionTag";
import { useLanguage, type ChurchPreference } from "./LanguageProvider";

function uniqueObservances(items: Observance[]) {
  const seen = new Map<string, Observance>();
  for (const item of items) seen.set(`${item.id}|${item.dateISO}`, item);
  return [...seen.values()];
}

export default function SearchExplorer() {
  const { locale, copy, church, setChurch, country, timeZone } = useLanguage();
  const feature = getFeatureCopy(locale);
  const calendarCountry = defaultReadyCalendarCountry(church);
  const [q, setQuery] = useState("");
  const [remote, setRemote] = useState<Observance[]>([]);
  const [loading, setLoading] = useState(false);
  const year = yearInTimeZone(timeZone);

  useEffect(() => {
    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      setQuery(params.get("q") ?? "");
      const requestedTradition = params.get("tradition");
      if (requestedTradition && TRADITIONS.includes(requestedTradition as (typeof TRADITIONS)[number])) {
        setChurch(requestedTradition as ChurchPreference);
      }
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [setChurch]);

  const dateIntent = useMemo(() => parseDiscoveryDate(q, year), [q, year]);
  const topics = useMemo(
    () =>
      q.trim()
        ? searchDiscoveryTopics(q, locale).slice(0, 9)
        : getPopularTopics().slice(0, 9),
    [q, locale],
  );
  const localItems = useMemo(() => {
    const filters = { tradition: church === "all" ? undefined : church };
    if (dateIntent)
      return getPublicObservancesForDate(dateIntent, locale, filters);
    const direct = searchPublicObservances(q, year, locale, filters);
    if (!q.trim()) return direct;
    const associated = topics
      .flatMap((topic) => getObservancesForTopic(topic, year, locale))
      .filter((item) => church === "all" || item.traditions.includes(church));
    return uniqueObservances([...associated, ...direct]);
  }, [q, church, year, locale, dateIntent, topics]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        const params = dateIntent
          ? new URLSearchParams({ date: dateIntent, locale })
          : new URLSearchParams({ q, year: String(year), locale });
        if (church !== "all") params.set("tradition", church);
        if (calendarCountry) params.set("country", calendarCountry);
        const endpoint = dateIntent ? "/api/v1/observances" : "/api/v1/search";
        setLoading(true);
        fetch(`${endpoint}?${params}`, { signal: controller.signal })
          .then((response) =>
            response.ok
              ? response.json()
              : Promise.reject(new Error("Search failed")),
          )
          .then((payload) =>
            setRemote(Array.isArray(payload?.data) ? payload.data : []),
          )
          .catch((error) => {
            if (error?.name !== "AbortError") setRemote([]);
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      },
      q ? 260 : 80,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, year, locale, church, calendarCountry, dateIntent]);

  const items = useMemo(
    () => uniqueObservances([...localItems, ...remote]).slice(0, 300),
    [localItems, remote],
  );

  return (
    <div className="page-stack">
      <section className="page-hero compact-hero">
        <div>
          <span className="eyebrow">{feature.findEyebrow}</span>
          <h1>{feature.navFind}</h1>
          <p>{feature.findIntro}</p>
        </div>
        <div className="hero-symbol">⌕</div>
      </section>
      <section className="search-card">
        <div className="search-controls">
          <div className="search-field">
            <span>⌕</span>
            <input
              value={q}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={feature.findPlaceholder}
            />
            {q ? (
              <button onClick={() => setQuery("")}>{copy.clear}</button>
            ) : null}
          </div>
          <select
            value={church}
            onChange={(event) =>
              setChurch(event.target.value as ChurchPreference)
            }
          >
            <option value="all">{copy.all}</option>
            {TRADITIONS.map((value) => (
              <option key={value} value={value}>
                {traditionLabel(copy, value)}
              </option>
            ))}
          </select>
        </div>
        {dateIntent ? (
          <div className="results-heading">
            <strong>{feature.dateMatch}</strong>
            <Link className="text-link" href={`/day/${dateIntent}`}>
              {dateIntent} →
            </Link>
          </div>
        ) : null}
        {topics.length ? (
          <section className="topic-results">
            <div className="section-heading compact">
              <div>
                <span className="eyebrow">{feature.topicResults}</span>
                <h2>{q || feature.popular}</h2>
              </div>
            </div>
            <div className="topic-card-grid">
              {topics.map((topic) => (
                <article
                  className="topic-card"
                  key={`${topic.kind}-${topic.slug}`}
                >
                  <span>
                    {topic.kind === "place"
                      ? feature.byPlace
                      : topic.kind === "profession"
                        ? feature.byProfession
                        : feature.associatedWith}
                  </span>
                  <h2>{topicLabel(topic, locale)}</h2>
                  <p>{topicDescription(topic, locale)}</p>
                  <Link className="text-link" href={topicPath(topic)}>
                    {feature.openTopic} →
                  </Link>
                </article>
              ))}
            </div>
          </section>
        ) : null}
        <div className="results-heading">
          <strong>
            {loading ? copy.loading : `${items.length} ${copy.results}`}
          </strong>
          <span>{dateIntent || q || feature.allResults}</span>
        </div>
        {items.length ? (
          <div className="result-grid">
            {items.map((item) => {
              const name = displayObservanceName(item.names, locale, item.name);
              const patronages = displayPatronages(item.patronages, locale);
              const existingProfileId = getExistingProfileId(item, year, locale);
              const profileId =
                existingProfileId ??
                (isRuntimePersonProfileEligible(item) ? item.id : null);
              const staticHref = approvedStaticProfileHref(item.id, profileId, locale);
              const summary = localizedSummary(item, locale);
              const scope = displayObservanceScope(item, locale, calendarCountry ?? country);
              return name ? (
                <article
                  className="result-card"
                  key={`${item.id}-${item.dateISO}`}
                >
                  <div className="result-meta">
                    <span>
                      {new Intl.DateTimeFormat(locale, {
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      }).format(new Date(`${item.dateISO}T00:00:00Z`))}
                    </span>
                    <span className="result-tradition-tags">
                      {item.traditions.map((value) => <TraditionTag key={value} tradition={value} compact />)}
                    </span>
                  </div>
                  <h2>{name}</h2>
                  <span className={`scope-label scope-${scope.kind}`}>
                    {scope.label}
                  </span>
                  {summary ? (
                    <>
                      <p lang={summary.language}>{summary.text}</p>
                      {summary.isFallback ? (
                        <small className="translation-fallback">
                          {fallbackLanguageLabel(locale)}
                        </small>
                      ) : null}
                    </>
                  ) : null}
                  <div className="tag-row">
                    <span>{copy[item.category]}</span>
                    {item.validationStatus ? (
                      <span>
                        {validationStatusLabel(item.validationStatus, locale)}
                      </span>
                    ) : null}
                    {patronages.slice(0, 3).map((value) => (
                      <span key={value}>{value}</span>
                    ))}
                  </div>
                  <div className="saint-preview-links">
                    {staticHref ? (<a className="btn btn-primary" href={staticHref}>{feature.openProfile}</a>) : profileId ? (
                      <Link
                        className="btn btn-primary"
                        href={`/saint/${encodeURIComponent(profileId)}?date=${encodeURIComponent(item.dateISO)}`}
                      >
                        {feature.openProfile}
                      </Link>
                    ) : null}
                    <Link className="text-link" href={`/day/${item.dateISO}`}>
                      {feature.openDay} →
                    </Link>
                  </div>
                </article>
              ) : null;
            })}
          </div>
        ) : (
          <div className="empty-state">
            <span>✦</span>
            <p>{feature.noMatch}</p>
          </div>
        )}
      </section>
    </div>
  );
}
