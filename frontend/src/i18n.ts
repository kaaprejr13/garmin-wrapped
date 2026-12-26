/** English is written in the code. tr() turns it into Slovenian: whole phrases, counted nouns, then sentence patterns. */
export type Lang = 'en' | 'sl'
const KEY = 'garmin-wrapped-language'

const start = (): Lang => {
  const asked = new URLSearchParams(location.search).get('lang')
  if (asked === 'sl' || asked === 'en') return asked
  try { const kept = localStorage.getItem(KEY); if (kept === 'sl' || kept === 'en') return kept } catch { /* storage switched off */ }
  return navigator.language.toLowerCase().startsWith('sl') ? 'sl' : 'en'
}
export let lang: Lang = start()

const EN = {
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  monthNames: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
}
const SL = {
  months: ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'],
  monthNames: ['januar', 'februar', 'marec', 'april', 'maj', 'junij', 'julij', 'avgust', 'september', 'oktober', 'november', 'december'],
  days: ['pon', 'tor', 'sre', 'čet', 'pet', 'sob', 'ned'],
}
/** "10. julija" needs the genitive */
export const SL_MONTHS_OF = ['januarja', 'februarja', 'marca', 'aprila', 'maja', 'junija', 'julija', 'avgusta', 'septembra', 'oktobra', 'novembra', 'decembra']
export const SL_WEEKDAYS = ['nedelja', 'ponedeljek', 'torek', 'sreda', 'četrtek', 'petek', 'sobota']

// The same arrays stay in use everywhere, so a language change swaps what is in them.
export const MONTHS = [...EN.months], MONTH_NAMES = [...EN.monthNames], DAYS = [...EN.days]
const fill = () => {
  const from = lang === 'sl' ? SL : EN
  MONTHS.splice(0, 12, ...from.months); MONTH_NAMES.splice(0, 12, ...from.monthNames); DAYS.splice(0, 7, ...from.days)
  document.documentElement.lang = lang
}
fill()
export function setLang(next: Lang) {
  lang = next
  try { localStorage.setItem(KEY, next) } catch { /* works for this visit only */ }
  fill()
}

type Forms = [one: string, two: string, few: string, many: string]
export const form = (n: number, f: Forms) => (Number.isInteger(n) ? f[({ 1: 0, 2: 1, 3: 2, 4: 2 } as Record<number, number>)[Math.abs(n) % 100] ?? 3] : f[2])
const same = (s: string): Forms => [s, s, s, s]

/** Counted nouns, keyed by their English plural */
const NOUNS: Record<string, Forms> = {
  activities: ['aktivnost', 'aktivnosti', 'aktivnosti', 'aktivnosti'],
  sessions: ['trening', 'treninga', 'treningi', 'treningov'],
  'gym sessions': ['obisk fitnesa', 'obiska fitnesa', 'obiski fitnesa', 'obiskov fitnesa'],
  days: ['dan', 'dneva', 'dnevi', 'dni'],
  'active days': ['aktiven dan', 'aktivna dneva', 'aktivni dnevi', 'aktivnih dni'],
  'different days': ['različen dan', 'različna dneva', 'različni dnevi', 'različnih dni'],
  'days in a row': ['dan zapored', 'dneva zapored', 'dnevi zapored', 'dni zapored'],
  'days apart': ['dan vmes', 'dneva vmes', 'dnevi vmes', 'dni vmes'],
  'km/h top speed': same('km/h največja hitrost'),
  nights: ['noč', 'noči', 'noči', 'noči'],
  hours: ['ura', 'uri', 'ure', 'ur'],
  weeks: ['teden', 'tedna', 'tedni', 'tednov'],
  months: ['mesec', 'meseca', 'meseci', 'mesecev'],
  types: ['vrsta', 'vrsti', 'vrste', 'vrst'],
  routes: ['pot', 'poti', 'poti', 'poti'],
  runs: ['spust', 'spusta', 'spusti', 'spustov'],
  sets: ['serija', 'seriji', 'serije', 'serij'],
  'hard sets': ['težka serija', 'težki seriji', 'težke serije', 'težkih serij'],
  sports: ['šport', 'športa', 'športi', 'športov'],
  'other sports': ['drug šport', 'druga športa', 'drugi športi', 'drugih športov'],
  'different ones': ['različen', 'različna', 'različni', 'različnih'],
  'with GPS': ['z GPS', 'z GPS', 'z GPS', 'z GPS'],
  'in total': same('skupaj'),
}
const ONE: Record<string, string> = { activity: 'activities', session: 'sessions', 'gym session': 'gym sessions', day: 'days', 'active day': 'active days', night: 'nights', week: 'weeks', month: 'months', route: 'routes', set: 'sets', run: 'runs' }

const WORDS: Record<string, string> = {
  // sports, kinds, metrics
  Cycling: 'Kolesarjenje', 'Walking and hiking': 'Hoja in pohodništvo', 'Alpine skiing': 'Alpsko smučanje', Running: 'Tek', Tennis: 'Tenis', 'Disc golf': 'Disk golf', Golf: 'Golf', Gym: 'Fitnes', Strength: 'Fitnes',
  'Stand up paddleboarding': 'Supanje', Swimming: 'Plavanje', 'Lap swimming': 'Plavanje v bazenu', 'Open water swimming': 'Plavanje na prostem', Yoga: 'Joga', Rowing: 'Veslanje', Other: 'Drugo', 'Other sports': 'Drugi športi', Multisport: 'Več športov',
  Road: 'Cesta', Gravel: 'Makadam', Indoor: 'Notri', Mountain: 'Gorsko', 'E-bike': 'E-kolo', Trail: 'Teren', Track: 'Steza', Walks: 'Sprehodi', Hikes: 'Pohodi',
  Sleep: 'Spanje', HRV: 'HRV', 'Resting heart rate': 'Srčni utrip v mirovanju', Stress: 'Stres', 'Body Battery peak': 'Najvišji Body Battery', Steps: 'Koraki', 'VO2 max, running': 'VO2 max, tek', 'VO2 max, cycling': 'VO2 max, kolo', Weight: 'Teža',
  // units and small words
  hours: 'ur', 'in total': 'skupaj', down: 'spusta', 'm down': 'm spusta', 'm up': 'm vzpona', km: 'km', m: 'm', kg: 'kg', ms: 'ms', bpm: 'utr/min', 'on average': 'povprečno', 'most often': 'največkrat', 'sleep score': 'ocena spanja', Value: 'Vrednost', Date: 'Datum', Time: 'Čas', Climb: 'Vzpon', Session: 'Trening', Month: 'Mesec', Day: 'Dan', Sport: 'Šport', Total: 'Skupaj', Type: 'Tip', Needed: 'Prag', 'What counts': 'Kaj šteje', Front: 'Spredaj', 'From behind': 'Zadaj', Back: 'Hrbet', Start: 'Začetek', Close: 'Zapri', Sessions: 'Treningi', Activities: 'Aktivnosti', Trend: 'Trend',
  'nothing logged': 'nič zabeleženega', 'a quiet week': 'miren teden', Rest: 'Počitek', rest: 'počitek', Quiet: 'Mirno', 'No data yet': 'Še ni podatkov', nothing: 'nič', sets: 'serij', 'on the way down': 'na poti navzdol',
  // opening, totals
  'Your year on one line': 'Tvoje leto v eni črti', 'Your year': 'Tvoje leto', 'Brighter months had more hours. Garmin activities.': 'Svetlejši meseci imajo več ur. Aktivnosti iz Garmina.', 'First one': 'Prva', 'Longest run': 'Najdaljši tek', 'Longest ride': 'Najdaljša vožnja', 'Most climbing': 'Največ vzpona', Highlight: 'Vrhunec', Sports: 'Športi', 'Most time first': 'Po porabljenem času', 'First and last': 'Prva in zadnja', 'From the first to the latest activity': 'Od prve do zadnje aktivnosti',
  'Hours per week': 'Ure na teden', 'Garmin, time in motion. Ski lifts left out.': 'Garmin, čas v gibanju. Brez žičnic.', 'Garmin, time in motion': 'Garmin, čas v gibanju', 'Sport split': 'Delež športov', 'By time': 'Po času', Distance: 'Razdalja', 'Without ski lifts and runs': 'Brez smučanja in žičnic', Climbing: 'Vzpon', 'Under your own power': 'Z lastno močjo', 'Active days': 'Aktivni dnevi',
  // sport screens
  'Highlight of the year': 'Vrhunec leta', 'Longest one': 'Najdaljša aktivnost', 'Biggest day': 'Največji dan', 'Descent by month': 'Spust po mesecih', 'Distance by month': 'Razdalja po mesecih', 'Time by month': 'Čas po mesecih', 'Garmin activities': 'Aktivnosti iz Garmina', 'Garmin ski runs. Lift rides are not counted.': 'Garminovi spusti. Vožnje z žičnico ne štejejo.', 'Garmin did not split runs and lifts, so time includes the lifts.': 'Garmin ni ločil spustov in žičnic, zato čas vključuje žičnice.',
  'What kind': 'Vrste', 'Which day': 'Kateri dan', 'What time': 'Ob kateri uri', 'Starts by hour': 'Začetki po urah', 'On the slopes': 'Na smučišču', Runs: 'Spusti', Days: 'Dnevi', 'Descent per day': 'Spust na dan', 'Best of': 'Najboljše', 'Longest distance': 'Najdaljša razdalja', 'Longest time': 'Najdaljši čas', 'Biggest month': 'Največji mesec', 'Biggest week': 'Največji teden', 'Triglav from sea level is 2,864 m': 'Triglav je visok 2864 m', 'All sessions': 'Vsi treningi', 'Newest first': 'Najnovejši prvi', 'Click a row for its route and details': 'Klikni vrstico za pot in podrobnosti',
  'Garmin GPS. Shared images hide the first and last 500 m.': 'Garmin GPS. Slike za deljenje skrijejo prvih in zadnjih 500 m.', 'Every session of the year, oldest first. Click one to open it.': 'Vsi treningi leta, od najstarejšega. Klikni za podrobnosti.',
  'Fastest times': 'Najhitrejši časi', 'Best stretch inside any run': 'Najboljši odsek v kateremkoli teku', 'Half marathon': 'Polmaraton', Marathon: 'Maraton', 'Fastest 40 km': 'Najhitrejših 40 km', 'Fastest 1 km': 'Najhitrejši kilometer', 'Fastest 5 km': 'Najhitrejših 5 km', 'Fastest 10 km': 'Najhitrejših 10 km', 'Fastest half marathon': 'Najhitrejši polmaraton', 'Fastest marathon': 'Najhitrejši maraton', 'Garmin. Pauses count, so this can be slower than your moving time.': 'Garmin. Premori štejejo, zato je čas lahko daljši od časa gibanja.',
  // also, records, routes
  'Also did': 'Tudi to', 'Fewer than 5 sessions': 'Manj kot 5 treningov', 'Time spent': 'Porabljen čas', When: 'Kdaj', 'Records of the year': 'Rekordi leta', 'Longest day': 'Najdaljši dan', 'Biggest one': 'Največja aktivnost', 'Skiing never counts as climbing: the lift did that': 'Smučanje ne šteje kot vzpon: to je delo žičnice', 'Longest streak': 'Najdaljši niz', 'Every week': 'Vsak teden', Hours: 'Ure', 'Biggest days': 'Največji dnevi', 'Everywhere you went': 'Kje vse je šla tvoja pot', 'Garmin GPS. Drag to move, scroll to zoom, click a line to open it.': 'Garmin GPS. Povleci za premik, zavrti kolesce za povečavo, klikni črto za podrobnosti.', Routes: 'Poti', 'By sport': 'Po športih', Filtered: 'Filtrirano', 'Click to show all': 'Klikni za prikaz vseh', 'Every activity had GPS': 'Vse aktivnosti imajo GPS', 'Garmin GPS': 'Garmin GPS',
  // body, muscles
  'Your year in averages': 'Tvoje leto v povprečjih', 'Watch data': 'Podatki z ure', 'A description, not medical advice.': 'To je opis, ne zdravniški nasvet.', 'Weekly mean': 'Tedensko povprečje', 'Best and worst weeks': 'Najboljši in najslabši tedni',
  'Muscle map': 'Zemljevid mišic', 'Every set your watch recorded counts as a hard set': 'Vsaka serija, ki jo je zabeležila ura, šteje kot težka', 'Hard sets per muscle': 'Težke serije po mišicah', 'Weight moved': 'Premaknjena teža', 'Sets by month': 'Serije po mesecih', 'Weight times repetitions': 'Teža krat ponovitve', Exercises: 'Vaje', '1 to 7 sets': '1 do 7 serij', '8 to 15': '8 do 15', '16 or more': '16 ali več', 'No sets': 'Brez serij',
  Quads: 'Stegna spredaj', Hamstrings: 'Stegna zadaj', Glutes: 'Zadnjica', Calves: 'Meča', Chest: 'Prsi', Triceps: 'Triceps', Shoulders: 'Ramena', Traps: 'Trapez', Biceps: 'Biceps', 'Lower back': 'Spodnji hrbet', Abs: 'Trebuh', Obliques: 'Stranski trebuh', Forearms: 'Podlakti',
  'Lat pulldown': 'Poteg na prsi', 'Bench dip': 'Sklece na klopi', 'Bench press': 'Potisk s prsi', 'Barbell bench press': 'Potisk s prsi s palico', 'Shoulder press': 'Potisk nad glavo', 'Dumbbell shoulder press': 'Potisk nad glavo z ročkama', 'Glute bridge': 'Dvig bokov', 'Barbell back squat': 'Počep s palico', 'Barbell row': 'Veslanje s palico', 'Romanian deadlift': 'Romunski mrtvi dvig', 'Dumbbell lunge': 'Izpadni korak z ročkama', Plank: 'Deska', 'Standing calf raise': 'Dvig na prste stoje', Squat: 'Počep', Deadlift: 'Mrtvi dvig', Row: 'Veslanje', 'Pull up': 'Zgib', 'Push up': 'Skleca', Curl: 'Upogib komolca', Lunge: 'Izpadni korak',
  // months, persona, closing
  'Month by month': 'Mesec za mesecem', 'Play the whole year': 'Predvajaj celo leto', 'Bar height is time. The colour is the sport that took most of it.': 'Višina stolpca je čas. Barva je šport, ki ga je vzel največ.', 'Your type': 'Tvoj tip', '1 of 8': '1 od 8', 'Picked by simple rules, shown on the right': 'Izbran po preprostih pravilih na desni', 'No single habit stood out, so no label sticks. That is a type too.': 'Nobena navada ne izstopa, zato se nobena nalepka ne prime. Tudi to je tip.', 'Activities looked at': 'Pregledane aktivnosti', 'Types you qualified for': 'Doseženi tipi', 'How close you came to each type': 'Kako blizu je bil vsak tip', 'Line = needed': 'Črta = prag', 'The type furthest past its line wins': 'Zmaga tip, ki najbolj preseže svojo črto',
  'the Mountain Goat': 'Gorski kozorog', 'the Weekend Escapist': 'Vikend na pobegu', 'the Early Bird': 'Zgodnja ptica', 'the Evening Shift': 'Večerna izmena', 'the One-Track Mind': 'Ena velika ljubezen', 'the Long Hauler': 'Dolga proga', 'the Metronome': 'Metronom', 'the Free Spirit': 'Svobodna duša',
  'Mountain Goat': 'Gorski kozorog', 'Weekend Escapist': 'Vikend na pobegu', 'Early Bird': 'Zgodnja ptica', 'Evening Shift': 'Večerna izmena', 'One-Track Mind': 'Ena velika ljubezen', 'Long Hauler': 'Dolga proga', Metronome: 'Metronom', 'Free Spirit': 'Svobodna duša',
  'Metres climbed per hour': 'Metri vzpona na uro', 'Share of hours on Saturday and Sunday': 'Delež ur v soboto in nedeljo', 'Share of starts before 9:00': 'Delež začetkov pred 9.00', 'Share of starts after 17:00': 'Delež začetkov po 17.00', 'Share of hours in one sport': 'Delež ur v enem športu', 'Share of hours in sessions over 3 h': 'Delež ur v treningih, daljših od 3 h', 'Share of weeks with 2 or more active days': 'Delež tednov z vsaj 2 aktivnima dnevoma',
  'You were': 'Tvoja vloga', 'Your sports': 'Tvoji športi', 'What now': 'In zdaj?', 'Every number here can be opened, filtered and hovered in the dashboard.': 'Na nadzorni plošči lahko vsako številko odpreš in raziščeš.', 'Explore the dashboard': 'Odpri nadzorno ploščo', 'Replay the year': 'Predvajaj leto', 'Click one to open it': 'Klikni za podrobnosti',
  // eyebrows and context
  'Space or arrow keys to move on': 'Naprej s preslednico ali puščicami', 'Sports with fewer than 5 sessions': 'Športi z manj kot 5 treningi', 'Drawn in date order': 'Narisano po datumih', 'Click a line to open it': 'Klikni črto za podrobnosti', 'Eight types, simple rules': 'Osem tipov, preprosta pravila', 'Drag the slider or press play': 'Povleci drsnik ali pritisni predvajaj', 'Map, totals and calendar move together': 'Zemljevid, vsote in koledar tečejo skupaj',
  // replay, activity, map
  'The year so far': 'Leto do zdaj', 'A day off': 'Prost dan', Totals: 'Vsote', Map: 'Zemljevid', Calendar: 'Koledar', Play: 'Predvajaj', Pause: 'Ustavi', 'Day of the year': 'Dan v letu', 'Distance downhill': 'Razdalja navzdol', 'Moving time': 'Čas gibanja', 'Start to finish': 'Od začetka do konca', Descent: 'Spust', Pace: 'Tempo', 'Average speed': 'Povprečna hitrost', 'Top speed': 'Največja hitrost', Elevation: 'Nadmorska višina', 'Loading the route…': 'Nalagam pot …', 'This activity has no GPS route.': 'Ta aktivnost nima poti GPS.', 'Zoom in': 'Približaj', 'Zoom out': 'Oddalji', 'Back to the start view': 'Nazaj na začetni pogled', 'Show all routes': 'Pokaži vse poti', '© OpenStreetMap contributors': '© OpenStreetMap contributors',
  // dock and panels
  Story: 'Zgodba', Overview: 'Pregled', Body: 'Telo', Muscles: 'Mišice', Records: 'Rekordi', Replay: 'Predvajanje leta', 'Share this card': 'Deli to kartico', 'Show as tables': 'Pokaži kot tabele', 'Photo and highlight': 'Slika in vrhunec', 'Garmin connection': 'Povezava z Garminom', 'Sample data': 'Izmišljeni podatki', 'Photo behind this screen': 'Slika v ozadju', 'Pick by date': 'Izberi po datumu', Save: 'Shrani',
  'Put your own pictures in the photos folder of this project, then open this again. Each screen picks one taken around the same time.': 'Dodaj svoje slike v mapo photos v tem projektu in odpri to okno še enkrat. Vsak zaslon izbere sliko iz istega časa.',
  'Highlight of the year: part of its name in Garmin, or your own title and its date, like Island trip @ 2026-08-15. Leave empty for the longest one.': 'Vrhunec leta: del imena v Garminu ali tvoj naslov in datum, na primer Izlet na otok @ 2026-08-15. Prazno pomeni najdaljšo aktivnost.',
  'Nothing here yet': 'Tukaj še ni ničesar', 'Sample data, not a real year. ': 'Izmišljeni podatki, ne pravo leto. ', 'Data from Garmin, stored on this computer. ': 'Podatki iz Garmina, shranjeni v tem računalniku. ', 'Photo: your own. ': 'Slika: tvoja. ', 'Landscape: painted by this app. ': 'Pokrajina: narisala aplikacija. ', 'Maps © OpenStreetMap contributors.': 'Zemljevidi © OpenStreetMap contributors.',
  // share and video
  'A 1080 × 1920 picture, made on this computer. Nothing is uploaded.': 'Slika 1080 × 1920, narejena v tem računalniku. Nič se ne naloži na splet.', 'This card holds your body data. It is only exported because you chose it.': 'Na tej kartici so podatki o tvojem telesu. Izvozi se samo na tvojo željo.', 'Hide the first and last 500 m of every route': 'Skrij prvih in zadnjih 500 m vsake poti', 'The picture now shows where you start and finish, which may be your home.': 'Slika zdaj pokaže, kje se poti začnejo in končajo. To je lahko tvoj dom.', 'Save picture': 'Shrani sliko', 'Drawing…': 'Rišem …', 'The picture could not be made.': 'Slike ni bilo mogoče narediti.', 'Sample data, not a real year': 'Izmišljeni podatki, ne pravo leto', 'No route to show': 'Ni poti za prikaz', 'Preview of the picture': 'Predogled slike',
  'in motion': 'v gibanju', activities: 'aktivnosti', 'active days': 'aktivni dnevi', distance: 'razdalja', climbing: 'vzpon', downhill: 'spusta', sessions: 'treningi', 'top speed': 'največja hitrost', 'other sports': 'drugi športi', 'days in a row': 'dni zapored', routes: 'poti', 'hard sets': 'težke serije', 'gym session': 'obisk fitnesa', 'gym sessions': 'obiski fitnesa', 'Hours by month': 'Ure po mesecih', 'Time by sport': 'Čas po športih', 'How close to each type': 'Kako blizu je vsak tip', sleep: 'spanje', hrv: 'HRV', 'resting heart rate': 'utrip v mirovanju', stress: 'stres', steps: 'koraki', 'fastest 5 km': 'najhitrejših 5 km', 'fastest 1 km': 'najhitrejši km',
  'Save as video': 'Shrani kot video', 'Your year as a video': 'Tvoje leto kot video', 'A 16 second clip for stories and chats, made on this computer. Nothing is uploaded.': '16-sekundni posnetek za zgodbe in klepete, narejen v tem računalniku. Nič se ne naloži na splet.', 'The first and last 500 m of every route are left out, so your front door is not in it.': 'Prvih in zadnjih 500 m vsake poti manjka, zato tvojih vhodnih vrat ni na posnetku.', 'Show the map behind the routes': 'Pokaži zemljevid pod potmi', 'Make the video': 'Naredi video', 'Make it again': 'Naredi znova', 'Save video': 'Shrani video', Cancel: 'Prekliči', 'This browser can’t make videos. Try Chrome or Edge.': 'Ta brskalnik ne zna narediti videa. Poskusi s Chromom ali Edgem.', 'The video could not be made.': 'Videa ni bilo mogoče narediti.', 'Preview of the video': 'Predogled videa',
  // connect
  'Your year lives here now.': 'Tvoje leto je zdaj tukaj.', 'Your year is still at Garmin.': 'Tvoje leto je še pri Garminu.', "Let's go and get it.": 'Čas je, da pride domov.', 'Everything stays on this computer': 'Vse ostane v tem računalniku', 'Sync again whenever you like': 'Osveži, kadar želiš', 'Connected to Garmin': 'Povezano z Garminom', 'Connect to Garmin': 'Poveži z Garminom', 'Your key is saved.': 'Ključ je shranjen.', 'The first sync is running.': 'Prva sinhronizacija poteka.', 'Nothing has been synced yet.': 'Nič še ni sinhronizirano.', 'Sync now': 'Osveži zdaj', 'Open my year': 'Odpri moje leto',
  'Choose Create Key and pick how long it should last. One year is the longest.': 'Izberi Create Key in določi, kako dolgo naj velja. Najdlje je eno leto.', 'Copy the key. Garmin shows it only once.': 'Kopiraj ključ. Garmin ga pokaže samo enkrat.', 'Personal API key': 'Ključ Personal API', 'Checking…': 'Preverjam …', Connect: 'Poveži', 'No key at hand?': 'Ni ključa pri roki?', 'Look around with a made-up year. It is labelled as sample data and never mixes with yours.': 'Razišči izmišljeno leto. Je jasno označeno in se nikoli ne pomeša s tvojim.', 'Open sample data': 'Odpri izmišljene podatke', 'Stopped. Your progress is saved.': 'Ustavljeno. Napredek je shranjen.', Stop: 'Ustavi', 'Sync progress': 'Napredek sinhronizacije',
  'Connecting to Garmin': 'Povezujem z Garminom', 'Reading your activity list': 'Berem seznam aktivnosti', 'Steps, stress and heart rate': 'Koraki, stres in srčni utrip', 'VO2 max': 'VO2 max', 'Up to date': 'Vse je osveženo', Stopped: 'Ustavljeno',
  'Garmin refused this key. It has probably expired or been deleted. Create a new one in Garmin Connect and paste it here.': 'Garmin je zavrnil ta ključ. Verjetno je potekel ali je izbrisan. Ustvari novega v Garmin Connect in ga prilepi sem.', "That doesn't look like a complete key. Copy it again, without spaces or line breaks.": 'To ni videti kot cel ključ. Kopiraj ga še enkrat, brez presledkov in novih vrstic.', 'Paste your Garmin key first.': 'Najprej prilepi svoj Garminov ključ.', "Couldn't reach Garmin. Check your internet connection.": 'Garmin ni dosegljiv. Preveri internetno povezavo.', "Garmin's limit is still active. Your progress is saved: sync again later.": 'Garminova omejitev še velja. Napredek je shranjen, osveži pozneje.', 'Garmin stopped accepting this key while syncing. Create a new one and paste it here.': 'Garmin je med sinhronizacijo nehal sprejemati ta ključ. Ustvari novega in ga prilepi sem.', 'The app is not running any more. Start it again and reload this page.': 'Aplikacija ne teče več. Zaženi jo znova in osveži stran.', 'That photo is no longer in the photos folder.': 'Te slike ni več v mapi photos.', "That activity isn't here any more.": 'Te aktivnosti ni več.',
  'daily summaries': 'dnevni povzetki', weight: 'teža', 'some routes': 'nekatere poti', 'activity types': 'vrste aktivnosti',
}

const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))
const N = '(-?[\\d.,]+)'
type Rule = [RegExp, (m: string[]) => string]
/** Sentences with something in the middle. The first match wins. */
const RULES: Rule[] = [
  [/^(\S+) (\d+\. \S+ \d{4})$/, m => (SL_WEEKDAYS.includes(m[1]) ? `${cap(m[1])}, ${m[2]}` : m[0])],
  [/^(\d.+) to (\d.+ \d{4})$/, m => `Od ${m[1]} do ${m[2]}`], [/^(\d.+) to (\d.+)$/, m => `${m[1]} do ${m[2]}`],
  [new RegExp(`^${N} sessions? on ${N} days?$`), m => `${count(m[1], 'sessions')} v ${m[2]} ${form(num(m[2]), ['dnevu', 'dneh', 'dneh', 'dneh'])}`],
  [new RegExp(`^On ${N} different days$`), m => `V ${m[1]} ${form(num(m[1]), ['dnevu', 'različnih dneh', 'različnih dneh', 'različnih dneh'])}`],
  [/^(\d+)%$/, m => `${m[1]} %`],
  [new RegExp(`^${N} bpm$`), m => `${m[1]} utr/min`], [new RegExp(`^${N} (min|× Triglav)$`), m => m[0]],
  [new RegExp(`^${N} m of climbing$`), m => `${m[1]} m vzpona`],
  [new RegExp(`^${N} m (up|down)$`), m => `${m[1]} m ${m[2] === 'up' ? 'vzpona' : 'spusta'}`],
  [new RegExp(`^${N} km/h (outdoors|top speed)$`), m => `${m[1]} km/h ${m[2] === 'outdoors' ? 'na prostem' : 'največja hitrost'}`],
  [new RegExp(`^${N} km/h $`), m => `${m[1]} km/h`],
  [/^([\d:]+) per km$/, m => `${m[1]} na km`],
  [/^(.+) (moving|on average|on the way down)$/, m => `${m[1]} ${{ moving: 'v gibanju', 'on average': 'povprečno', 'on the way down': 'na poti navzdol' }[m[2]]}`],
  [/^(.+) in total$/, m => `${m[1]} skupaj`],
  [/^(.+) of skiing, lifts not counted$/, m => `${m[1]} smučanja, brez žičnic`],
  [new RegExp(`^${N} sports with their own chapter$`), m => `${count(m[1], 'sports')} s svojim poglavjem`],
  [/^Garmin data starts on (.+)$/, m => `Garminovi podatki od ${m[1]}`],
  [/^Longest streak ([\d.,]+) days?$/, m => `Najdaljši niz: ${count(m[1], 'days')}`],
  [/^Biggest week:? (.+), from (.+)$/, m => `Največji teden: ${m[1]}, od ${m[2]}`],
  [/^Biggest week (.+)$/, m => `Največji teden: ${m[1]}`],
  [/^Biggest month, (.+)$/, m => `Največji mesec, ${m[1]}`],
  [new RegExp(`^Of ${N} days so far$`), m => `Od ${m[1]} ${form(num(m[1]), ['dneva', 'dni', 'dni', 'dni'])} do zdaj`],
  [new RegExp(`^${N} of ${N} activities have GPS$`), m => `${m[1]} od ${m[2]} aktivnosti ima GPS`],
  [new RegExp(`^${N} activit(?:y|ies) had no GPS$`), m => `${count(m[1], 'activities')} brez GPS`],
  [/^From (.+)$/, m => `Od ${m[1]}`], [/^To (.+)$/, m => `Do ${m[1]}`], [/^by (.+)$/, m => `do ${m[1]}`], [/^at (.+)$/, m => `pri ${m[1]}`], [/^week of (.+)$/, m => `teden od ${m[1]}`],
  [/^(.+), added up$/, m => `${tr(m[1])}, seštevek`], [/^(.+), week by week$/, m => `${tr(m[1])}, teden za tednom`], [/^(.+), day by day$/, m => `${m[1]}, dan za dnem`], [/^(.+) by month$/, m => `${tr(m[1])} po mesecih`],
  [/^Watch data starts on (.+)\. A description, not medical advice\.$/, m => `Podatki z ure od ${m[1]}. To je opis, ne zdravniški nasvet.`],
  [/^Best week (.+), worst (.+)$/, m => `Najboljši teden ${m[1]}, najslabši ${m[2]}`], [/^Highest week (.+), lowest (.+)$/, m => `Najvišji teden ${m[1]}, najnižji ${m[2]}`],
  [new RegExp(`^Based on ${N} (gym sessions?|sessions?|activities)$`), m => `Na podlagi ${m[1]} ${form(num(m[1]), m[2] === 'activities' ? ['aktivnosti', 'aktivnosti', 'aktivnosti', 'aktivnosti'] : ['obiska fitnesa', 'obiskov fitnesa', 'obiskov fitnesa', 'obiskov fitnesa'])}`],
  [new RegExp(`^${N} sets recorded in (.+) at the gym$`), m => `${count(m[1], 'sets')} v ${m[2]} fitnesa`], [new RegExp(`^${N} sets recorded$`), m => count(m[1], 'sets')], [new RegExp(`^${N} kg moved$`), m => `${m[1]} kg premaknjenih`],
  [new RegExp(`^(?:hard )?sets for (.+)$`), m => `serij: ${tr(cap(m[1])).toLowerCase()}`],
  [/^(.+) was the biggest$/, m => `Največji je bil ${m[1]}`],
  [/^% (.+)$/, m => `% ${tr(cap(m[1])).toLowerCase()}`],
  [/^(\d{4}) in totals$/, m => `Leto ${m[1]} v številkah`], [/^(\d{4}), the short ones$/, m => `${m[1]}, krajše vloge`], [/^Your (\d{4}) type$/, m => `Tvoj tip leta ${m[1]}`], [/^(\d{4}) in the gym$/, m => `${m[1]} v fitnesu`],
  [/^the summary$/, () => 'povzetek'], [/^Body and recovery$/, () => 'Telo in regeneracija'], [/^Records and biggest days$/, () => 'Rekordi in največji dnevi'], [/^Muscles$/, () => 'Mišice'],
  [/^(.+): (.+)\. The bar for this type is (.+), and you cleared it by the widest margin\.$/, m => `${tr(m[1])}: ${m[2]}. Prag za ta tip je ${m[3]}, tvoj rezultat pa ga preseže najbolj od vseh.`],
  [/^(Sleep|HRV|Resting heart rate|Stress|Body Battery peak|Steps|Weight) (.+)$/, m => `${tr(m[1])} ${tr(m[2])}`],
  [/^Route (\d+) of (\d+)$/, m => `Pot ${m[1]} od ${m[2]}`], [/^Skipped (.+?): (.+)$/, m => `Izpuščeno (${tr(m[1])}): ${tr(m[2])}`], [/^(Sleep|HRV), (\w+)$/, m => `${tr(m[1])}, ${SL.monthNames[EN.monthNames.indexOf(m[2])] ?? m[2]}`], [/^(sleep|HRV) from (.+) to (.+)$/i, m => `${tr(cap(m[1])).toLowerCase()} od ${m[2]} do ${m[3]}`],
  [/^Garmin (declined a request|had a problem) \(HTTP (\d+)\)\.$/, m => `Garmin ${m[1].startsWith('dec') ? 'je zavrnil zahtevo' : 'ima težave'} (HTTP ${m[2]}).`],
  [/^Garmin asked for a break\. Continuing in (\d+) s\.$/, m => `Garmin prosi za premor. Nadaljujem čez ${m[1]} s.`], [new RegExp(`^Done\\. ${N} activities on this computer\\.$`), m => `Končano. V tem računalniku: ${count(m[1], 'activities')}.`], [new RegExp(`^${N} activities so far\\.$`), m => `Do zdaj ${count(m[1], 'activities')}.`], [/^Last sync: (.+)\.$/, m => `Zadnja sinhronizacija: ${m[1]}.`],
  [/^There are no activities from (\d+) on this computer\.$/, m => `V tem računalniku ni aktivnosti iz leta ${m[1]}.`],
  [/^Photo from (.+)$/, m => `Slika z dne ${m[1]}`], [/^Photo without a date$/, () => 'Slika brez datuma'], [/^Part (\d+) of (\d+)$/, m => `${m[1]}. del od ${m[2]}`], [/^Part (\d+)$/, m => `${m[1]}. del`], [/^Making the video, (\d+)%$/, m => `Delam video, ${m[1]} %`],
  [/^One mountain stands for (\d+) Triglavs$/, m => `Ena gora pomeni ${m[1]} Triglavov`],
  [/^(.+), (\d+ \w.*|[\d.,]+ km|.+ h \d\d)$/, m => `${tr(m[1])}, ${m[2]}`],
]
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const count = (n: string, noun: string) => `${n} ${form(num(n), NOUNS[noun])}`

const DONE = new Set([...Object.values(WORDS), ...SL.monthNames, ...SL.months, ...SL.days, ...SL_WEEKDAYS])
const DATE = new RegExp(`^(\\S+,? )?\\d{1,2}\\. (${[...SL_MONTHS_OF, ...SL.months].join('|')})( \\d{4})?$`)

/** Texts nobody translated yet. Checked by the walk through all screens before a release. */
export const missing = new Set<string>()
if (import.meta.env.DEV || location.search.includes('check-language')) (window as unknown as { missing: Set<string> }).missing = missing

export function tr(s: string): string
export function tr(s: string | undefined): string | undefined
export function tr(s: string | undefined): string | undefined {
  if (lang === 'en' || !s) return s
  if (WORDS[s] !== undefined) return WORDS[s]
  if (DONE.has(s)) return s
  if (s.includes(' / ')) return s.split(' / ').map((p, i) => (i ? tr(p).replace(/^Od /, 'od ') : tr(p))).join(' / ')
  const m = /^(-?[\d.,]+)\s(.+)$/.exec(s)
  if (m && (NOUNS[m[2]] || ONE[m[2]])) return count(m[1], NOUNS[m[2]] ? m[2] : ONE[m[2]])
  for (const [re, to] of RULES) { const hit = re.exec(s); if (hit) return to(hit) }
  if (/[a-z]{3}/i.test(s) && !DATE.test(s)) missing.add(s)
  return s
}
/** The word after a big number: 1 ura, 2 uri, 3 ure, 5 ur */
export const trUnit = (unit: string | undefined, n: number | undefined) =>
  lang === 'sl' && unit && n !== undefined && (NOUNS[unit] || ONE[unit]) ? form(n, NOUNS[unit] ?? NOUNS[ONE[unit]]) : tr(unit)
