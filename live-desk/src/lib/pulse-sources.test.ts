import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fromGdacs,
  fromNhc,
  fromSmithsonian,
  fromUsgs,
  fromUsgsVolcanoes,
  mergePulse,
} from "./pulse-sources.ts";
import { pulseIndex, rankScore, sourceState, type PulseEvent } from "./pulse.ts";

const NOW = Date.parse("2026-12-31T12:00:00Z");

describe("pulse sources", () => {
  it("keeps a real USGS quake and drops a null island point", () => {
    const events = fromUsgs(
      {
        features: [
          {
            id: "ok",
            properties: { mag: 5.4, place: "Greece", time: NOW, title: "M 5.4 — Greece", url: "https://example.test/q" },
            geometry: { coordinates: [22.1, 38.2, 10] },
          },
          {
            id: "zero",
            properties: { mag: 6, place: "Nowhere", time: NOW },
            geometry: { coordinates: [0, 0, 10] },
          },
        ],
      },
      4.5,
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].source, "USGS");
    assert.equal(events[0].lat, 38.2);
  });

  it("keeps a recent GDACS fire and drops a stale cyclone and a small quake", () => {
    const events = fromGdacs(
      {
        features: [
          {
            geometry: { type: "Point", coordinates: [8.1, 9.2] },
            properties: {
              eventtype: "WF",
              eventid: 9,
              name: "Forest fires in Nigeria",
              alertlevel: "Green",
              country: "Nigeria",
              fromdate: "2026-12-29T00:00:00",
              severitydata: { severitytext: "Green impact for forestfire in 12500 ha" },
              url: { report: "https://www.gdacs.org/report.aspx?eventtype=WF&eventid=9" },
            },
          },
          {
            geometry: { type: "Point", coordinates: [80, 15] },
            properties: {
              eventtype: "WF",
              eventid: 10,
              name: "Forest fires in Chad",
              alertlevel: "Green",
              country: "Chad",
              fromdate: "2026-12-30T00:00:00",
              severitydata: { severitytext: "Green impact for forestfire in 8532 ha" },
            },
          },
          {
            geometry: { type: "Point", coordinates: [80, 15] },
            properties: {
              eventtype: "TC",
              eventid: 3,
              name: "Tropical Cyclone OLD",
              alertlevel: "Red",
              country: "India",
              fromdate: "2026-10-01T00:00:00",
            },
          },
          {
            geometry: { type: "Point", coordinates: [22, 38] },
            properties: {
              eventtype: "EQ",
              eventid: 4,
              name: "Earthquake in Greece",
              alertlevel: "Green",
              country: "Greece",
              fromdate: "2026-12-31T01:00:00",
              severitydata: { severity: 4.6, severitytext: "Magnitude 4.6M" },
            },
          },
        ],
      },
      NOW,
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, "wildfire");
    assert.equal(events[0].id, "gdacs-WF-9");
    assert.ok(events[0].severity >= 6.4);
  });

  it("parses an NOAA storm and an empty basin", () => {
    assert.deepEqual(fromNhc({ activeStorms: [] }), []);
    const [storm] = fromNhc({
      activeStorms: [
        {
          id: "al092026",
          name: "Helene",
          classification: "HU",
          intensity: "90",
          pressure: "960",
          latitude: "27.4N",
          longitude: "84.1W",
          movementSpeed: 12,
          lastUpdate: "2026-12-31T15:00:00.000Z",
          publicAdvisory: { url: "https://www.nhc.noaa.gov/text/example.shtml" },
        },
      ],
    });
    assert.equal(storm.source, "NOAA NHC");
    assert.equal(storm.lat, 27.4);
    assert.equal(storm.lng, -84.1);
    assert.equal(storm.kind, "storm");
    assert.ok(storm.severity >= 7.2);
  });

  it("reads a USGS volcano alert and a Smithsonian bulletin point", () => {
    const [kilauea] = fromUsgsVolcanoes([
      {
        noticeId: "n1",
        vName: "Kilauea",
        lat: 19.421,
        long: -155.287,
        colorCode: "YELLOW",
        alertLevel: "ADVISORY",
        sentUtc: "2026-12-30 18:25:05",
        noticeUrl: "https://volcanoes.usgs.gov/hans2/view/notice/n1",
        noticeSynopsis: "Summit eruption paused.",
      },
    ]);
    assert.equal(kilauea.lng, -155.287);
    assert.equal(kilauea.severity, 6.2);
    const xml = `<?xml version="1.0"?><rss><channel><item><title>Kanlaon (Philippines) - Report - New Unrest</title><link>https://volcano.si.edu/reports_weekly.cfm</link><guid>https://volcano.si.edu/reports_weekly.cfm#vn_272020</guid><pubDate>Wed, 30 Dec 2026 03:18:15 -0400</pubDate><description><p>Seismicity increased.</p></description><georss:point>10.4096 123.1300</georss:point></item></channel></rss>`;
    const [kanlaon] = fromSmithsonian(xml);
    assert.equal(kanlaon.lat, 10.4096);
    assert.equal(kanlaon.lng, 123.13);
    assert.equal(kanlaon.place, "Philippines");
    assert.equal(kanlaon.severity, 7.2);
  });

  it("does not plot a GDACS quake on top of the same USGS event", () => {
    const usgs = fromUsgs(
      {
        features: [
          {
            id: "java",
            properties: { mag: 6, place: "Java", time: Date.parse("2026-12-31T02:17:00Z"), title: "M 6.0 — Java" },
            geometry: { coordinates: [111.83, -9.42, 67] },
          },
        ],
      },
      4.5,
    );
    const gdacs = fromGdacs(
      {
        features: [
          {
            geometry: { type: "Point", coordinates: [111.9, -9.5] },
            properties: {
              eventtype: "EQ",
              eventid: 8,
              name: "Earthquake in Indonesia",
              alertlevel: "Green",
              country: "Indonesia",
              fromdate: "2026-12-31T02:17:00",
              severitydata: { severity: 6, severitytext: "Magnitude 6M" },
            },
          },
        ],
      },
      NOW,
    );
    const merged = mergePulse([usgs, gdacs]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].source, "USGS");
  });

  it("ranks a fresh quake above an old routine fire", () => {
    const quake = event({ id: "q", kind: "seismic", severity: 6, time: new Date(NOW - 2 * 60 * 60 * 1000).toISOString() });
    const fire = event({
      id: "f",
      kind: "wildfire",
      severity: 4.4,
      time: new Date(NOW - 10 * 24 * 60 * 60 * 1000).toISOString(),
    });
    assert.ok(rankScore(quake, NOW) > rankScore(fire, NOW));
    assert.equal(mergePulse([[fire], [quake]], NOW)[0].id, "q");
  });

  it("ignores routine fires in the desk index and keeps an empty basin distinct from a down sensor", () => {
    const fires = Array.from({ length: 12 }, (_, index) =>
      event({ id: `f${index}`, kind: "wildfire", severity: 4.4, time: new Date(NOW).toISOString() }),
    );
    assert.equal(pulseIndex(fires, NOW), 0);
    assert.equal(pulseIndex([event({ kind: "seismic", severity: 6, time: new Date(NOW).toISOString() })], NOW), 18);
    assert.equal(pulseIndex([event({ kind: "storm", severity: 6.6, time: new Date(NOW).toISOString() })], NOW), 8);
    assert.equal(sourceState(true, 0), "empty");
    assert.equal(sourceState(false, 0), "down");
    assert.equal(sourceState(true, 3), "ok");
  });
});

function event(patch: Partial<PulseEvent> & Pick<PulseEvent, "kind" | "severity" | "time"> & { id?: string }): PulseEvent {
  return {
    id: patch.id ?? "e",
    title: patch.title ?? "Signal",
    place: patch.place ?? "Somewhere",
    kind: patch.kind,
    lat: patch.lat ?? 10,
    lng: patch.lng ?? 20,
    severity: patch.severity,
    time: patch.time,
    source: patch.source ?? "Test",
    url: patch.url ?? "https://example.test",
    detail: patch.detail ?? "",
  };
}
