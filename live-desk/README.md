# Live desk

Signal desk used by the globe preview. It does not replace the Go services.

Feeds, in priority order:

- USGS earthquakes
- NASA EONET
- NOAA National Hurricane Center (empty basin stays empty, not a failure)
- USGS volcano alerts
- Smithsonian weekly volcanic activity bulletin
- GDACS for the last 14 days

GDACS fires are kept only when the alert is orange or red, or the area is at least 10,000 ha. A GDACS quake that sits on the same USGS event is dropped.

The list is ordered by severity times recency, so a fresh M6 stays above an old routine fire. The desk index counts quakes, red or orange storms, and volcano unrest. Routine fires do not move it.

Source pills are `ok`, `empty`, or `down`.
