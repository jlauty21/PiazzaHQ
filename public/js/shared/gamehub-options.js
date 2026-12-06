// Game Hub lists the control app and the wall display's Live Edit both use, so the two option panels offer the same leagues, views and wording.
// The league keys and names match LEAGUES in src/scores.js (test/unit/scores.test.js checks that they do).
const GH_LEAGUE_GROUPS = [
  ['American sports', [['nfl', 'NFL'], ['ncaaf', 'College Football'], ['nba', 'NBA'], ['wnba', 'WNBA'], ['ncaam', "Men's College Basketball"], ['ncaaw', "Women's College Basketball"], ['mlb', 'MLB'], ['nhl', 'NHL']]],
  ['Soccer · England and Scotland', [['epl', 'Premier League'], ['championship', 'EFL Championship'], ['facup', 'FA Cup'], ['carabao', 'Carabao Cup'], ['wsl', "Women's Super League"], ['scotprem', 'Scottish Premiership']]],
  ['Soccer · Europe', [['laliga', 'La Liga'], ['laliga2', 'La Liga 2'], ['copadelrey', 'Copa del Rey'], ['bundesliga', 'Bundesliga'], ['bundesliga2', '2. Bundesliga'], ['seriea', 'Serie A'], ['serieb', 'Serie B'], ['ligue1', 'Ligue 1'], ['ligue2', 'Ligue 2'],
    ['eredivisie', 'Eredivisie'], ['primeira', 'Primeira Liga'], ['jupiler', 'Belgian Pro League'], ['superlig', 'Süper Lig'], ['greek', 'Greek Super League'], ['austria', 'Austrian Bundesliga'], ['swiss', 'Swiss Super League'],
    ['denmark', 'Danish Superliga'], ['sweden', 'Allsvenskan'], ['norway', 'Eliteserien']]],
  ['Soccer · European competitions', [['ucl', 'Champions League'], ['uel', 'Europa League'], ['uecl', 'Conference League'], ['nations', 'UEFA Nations League'], ['euro', 'European Championship'], ['weuro', "Women's European Championship"]]],
  ['Soccer · the Americas', [['mls', 'MLS'], ['nwsl', 'NWSL'], ['ligamx', 'Liga MX'], ['brasileirao', 'Brasileirão'], ['argprimera', 'Liga Profesional (Argentina)'], ['colombia', 'Primera A (Colombia)'], ['chile', 'Primera División (Chile)'],
    ['libertadores', 'Copa Libertadores'], ['copaamerica', 'Copa América'], ['concacafcl', 'Concacaf Champions Cup'], ['goldcup', 'Gold Cup']]],
  ['Soccer · Asia, Africa and Oceania', [['aleague', 'A-League'], ['jleague', 'J1 League'], ['csl', 'Chinese Super League'], ['isl', 'Indian Super League'], ['psl', 'South African Premiership'], ['asiancup', 'AFC Asian Cup'], ['afcon', 'Africa Cup of Nations']]],
  ['Soccer · world tournaments', [['worldcup', 'World Cup'], ['wwc', "Women's World Cup"], ['cwc', 'Club World Cup']]],
  ['Rugby and Australian rules', [['sixnations', 'Six Nations'], ['rugbychamp', 'The Rugby Championship'], ['rugbytest', 'Rugby internationals'], ['rwc', 'Rugby World Cup'], ['premrugby', 'Premiership Rugby'], ['urc', 'United Rugby Championship'],
    ['top14', 'Top 14'], ['championscup', 'Champions Cup'], ['superrugby', 'Super Rugby Pacific'], ['mlr', 'Major League Rugby'], ['nrl', 'NRL'], ['afl', 'AFL']]],
];
const GH_LEAGUES = GH_LEAGUE_GROUPS.flatMap(([, list]) => list);
const GH_DISCLAIMER = 'Scores and schedules come from ESPN’s public data. Piazza HQ is not affiliated with or endorsed by ESPN or any league. Team names and logos belong to their teams and leagues.';
const GH_VIEWS = [['live', 'Game card'], ['scoreboard', 'Scoreboard'], ['next', 'Next game'], ['schedule', 'Schedule'], ['results', 'Past results'], ['pickem', "Family pick'em"]];
