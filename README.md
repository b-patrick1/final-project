# Texas Election Results & Migration Dashboard

An interactive data analytics dashboard exploring changes in Texas county-level gubernatorial election results between 2022 and 2026, alongside domestic migration, California-origin migration, and median household income.

**[View the Interactive Dashboard](https://b-patrick1.github.io/final-project/texas_election_dashboard.html)**  
---

## Project Overview

This project examines how voting patterns across Texas counties changed between the 2022 and 2026 gubernatorial elections. It combines county-level election results with domestic migration and demographic data to explore whether geographic patterns in migration and household income are associated with changes in Democratic vote share.

The dashboard allows users to explore election results at the statewide and county levels, compare election years, identify counties with the largest changes in voting patterns, and examine relationships between migration, income, and election outcomes.

The goal is to make county-level election and demographic data easier to explore through interactive visualizations.

## Research Questions

The dashboard explores several questions:

- How did Democratic and Republican vote shares change across Texas counties between 2022 and 2026?
- Which counties experienced the largest increases in Democratic vote share?
- How do county-level migration patterns relate to changes in Democratic vote share?
- Is there an observable relationship between migration from California and changes in voting patterns?
- How does median household income relate to county-level election results?

These analyses identify geographic patterns and associations. They do not establish that migration or income caused changes in voting behavior or that individual residents voted in a particular way.

## Dashboard Features

The interactive dashboard includes:

- **Statewide KPIs:** Total votes, Democratic vote share, Republican vote share, and changes in Democratic vote share.
- **County Map:** A map of all 254 Texas counties shaded by Democratic vote share.
- **Election Year Comparison:** Switch between 2022 and 2026 election results.
- **County Analysis:** Filter results by individual counties and median household income.
- **Vote Breakdown:** Compare Democratic, Republican, and other votes.
- **County Vote Shifts:** Identify counties with the largest increases in Democratic vote share.
- **Migration Analysis:** Explore the relationship between domestic migration and changes in Democratic vote share.
- **California Migration Analysis:** Examine California-origin migration as a share of total domestic migration.
- **Income Analysis:** Compare median household income with Democratic vote share.

## Data Sources

The project combines election results and county-level demographic datasets.

| Dataset | Description |
|---|---|
| 2022 Texas election results | County-level gubernatorial election results |
| 2026 Texas election results | County-level gubernatorial election results from Call the Map |
| County migration | Domestic migration data by county |
| California migration | Migration from California to Texas counties |
| County income | Median household income by county |

### 2026 Election Results

The 2026 election data is retrieved from [Call the Map](https://www.callthemap.com/results/governors/texas).

The project uses its county-level Texas Governor results dataset:

[Call the Map – Texas Governor County Data](https://www.callthemap.com/results/data/2026/counties/GOV-TX.csv)

The data includes candidate vote totals, other votes, total votes, county FIPS codes, and reporting metadata.

**Important:** The results are preliminary and unofficial until certified by the appropriate Texas authorities. A race being called by Call the Map does not mean the results have been officially certified. The dashboard displays the available reporting and certification status.

### 2022 Election Results

The 2022 county-level gubernatorial election results are used as the comparison baseline.

The original dataset contains Democratic and Republican candidate vote totals. Because the source does not provide a directly observed total-ballot field in the same format, total ballots are reconstructed using Democratic votes and the reported Democratic vote share. This calculation accounts for the implied votes received by other candidates.

The reconstructed denominator is used to calculate comparable all-ballot vote shares.

I downloaded the County By County Canvas Results for the 2022 November 8th General Election: https://results.texas-election.com/races

### Migration and Income Data

The project also incorporates county-level domestic migration, California-origin migration, and median household income.

California-origin migration is examined as a share of total domestic migration rather than as a percentage of county population.

Some migration data may be unavailable because of source disclosure limitations. Missing values are retained as missing rather than treated as zero.

Median Income Data Source: https://data.census.gov/table/ACSDT5Y2024.B19013?q=B19013&g=040XX00US48$0500000&tp=false

County-County Inflows/California Migration Data: https://www.irs.gov/statistics/soi-tax-stats-data-by-geographic-area

## Methodology

### Data Preparation

Data preparation and transformation are performed using Malloy and DuckDB.

The 2026 election dataset is retrieved from Call the Map and transformed to:

- Filter for the Texas gubernatorial race.
- Identify Democratic and Republican candidates using party information.
- Standardize candidate vote totals into Democratic and Republican vote fields.
- Preserve votes received by other candidates.
- Standardize county FIPS codes for joining datasets.
- Retain county-level reporting metadata.

The dashboard combines datasets using standardized county FIPS codes.

### Election Measures

Democratic and Republican vote shares are calculated using total ballots, including votes for other candidates.

The primary comparison measure is:

**Change in Democratic Vote Share**

2026 Democratic Vote Share − 2022 Democratic Vote Share

A positive value indicates an increase in Democratic vote share, while a negative value indicates a decrease.

Republican vote share is calculated independently using Republican candidate votes rather than assuming it is simply the inverse of Democratic vote share.

### County Coverage

The 2026 election dataset includes all 254 Texas counties.

Coverage varies across the supporting datasets:

- Election results: 254 counties
- 2022 election results: 254 counties
- Domestic migration: 247 counties
- California-origin migration: 39 counties with disclosed values
- Median household income: 254 counties

Unavailable observations are not automatically converted to zero.

### Interpretation

The analysis is conducted at the county level. Relationships between migration, income, and election results should be interpreted as geographic associations rather than evidence of individual voter behavior or causation.

## Automated Data Updates

The project uses GitHub Actions to periodically check for updated 2026 Texas gubernatorial election results.

The workflow runs daily and can also be triggered manually.

The update process:

1. Downloads the latest Texas Governor county-level data from Call the Map.
2. Retrieves race status and source metadata.
3. Validates county coverage, FIPS codes, and vote totals.
4. Applies the project's data transformations.
5. Exports updated datasets to Parquet format.
6. Rebuilds the static dashboard when the source data changes.
7. Commits and pushes updated files when necessary.
8. Deploys the updated dashboard through GitHub Pages.

The workflow also checks for metadata changes, allowing the dashboard's freshness and certification information to update even when vote totals remain unchanged.

If the upstream data has not changed, the workflow skips unnecessary file updates and commits.

**Note:** The dashboard does not retrieve live data every time a visitor opens it. GitHub Actions refreshes the data, and the static dashboard is republished when updates are detected. Updates depend on the availability and freshness of the upstream source.

## Technologies Used

- **Malloy:** Data modeling, transformations, measures, and analytical queries.
- **DuckDB:** Data processing and querying.
- **Parquet:** Storage of cleaned datasets for browser-based analysis.
- **JavaScript / JSX:** Dashboard interface and interactive functionality.
- **GitHub Actions:** Automated data refresh and dashboard rebuilding.
- **GitHub Pages:** Static dashboard hosting.
- **Git / GitHub CLI:** Version control and repository management.

## Repository Structure

```text
final-project/
│
├── .github/
│   └── workflows/
│       └── refresh-2026-data.yml
│
├── data/
│   ├── county_results_2022.xlsx
│   ├── county_results_2026.xlsx
│   ├── county_migration.xlsx
│   ├── california_inflow.xlsx
│   ├── county_income.xlsx
│   ├── gov_tx_counties_2026.csv
│   └── gov_tx_2026_meta.json
│
├── dashboards/
│   ├── texas_election_dashboard.malloy
│   └── texas_election_dashboard.jsx
│
├── docs/
│   ├── assets/
│   ├── texas_election_dashboard.html
│   └── *.parquet
│
├── scripts/
│   ├── refresh_2026_data.mjs
│   └── fix_bundle_paths.mjs
│
├── texas_elections.malloy
├── index.malloy
├── malloy_model.malloynb
└── README.md
```

## Viewing the Dashboard

The dashboard is hosted through GitHub Pages and can be accessed here:

**[Open the Texas Election Results & Migration Dashboard](https://b-patrick1.github.io/final-project/texas_election_dashboard.html)**

The dashboard runs as a static website and uses the bundled Parquet datasets, allowing users to interact with the visualizations directly in their browser.

## Future Improvements

Potential future improvements include:

- Updating the 2026 election results when official certification becomes available.
- Expanding the analysis to additional election cycles.
- Incorporating additional demographic and population datasets.
- Exploring additional relationships between migration and county-level voting patterns.
- Improving the dashboard's interactive filtering and comparison capabilities.

---

*This project was developed as a business analytics graduate project to explore the use of data modeling, automated data pipelines, and interactive visualization in analyzing geographic election trends.*
