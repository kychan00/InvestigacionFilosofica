// Bibliographic authority, not a claim of full-text availability.
// Published/listed volumes transcribed from the publisher's edition plan.
// GA 72, 92 and 93 are not included: the plan has no linked edition.
const PLAN = "https://www.klostermann.de/Buecher/Seite-/-Kategorie/Editionsplan";
const SOCIETY = "https://www.sociedadheidegger.org/listado-de-la-gesamtausgabe-de-heidegger";
export const HEIDEGGER_OPENALEX_ID = "A5101074400";
export const HEIDEGGER_WIKIDATA_ID = "Q48301";

const volumes = `1|Frühe Schriften|Primeros escritos
2|Sein und Zeit|Ser y tiempo|Being and Time|1927
3|Kant und das Problem der Metaphysik|Kant y el problema de la metafísica|Kant and the Problem of Metaphysics|1929
4|Erläuterungen zu Hölderlins Dichtung|Interpretaciones sobre la poesía de Hölderlin|Elucidations of Hölderlin's Poetry
5|Holzwege|Caminos de bosque|Off the Beaten Track|1950
6.1|Nietzsche I|Nietzsche I||1961
6.2|Nietzsche II|Nietzsche II||1961
7|Vorträge und Aufsätze|Conferencias y artículos||1954
8|Was heißt Denken?|¿Qué significa pensar?|What Is Called Thinking?|1954
9|Wegmarken|Hitos|Pathmarks
10|Der Satz vom Grund|La proposición del fundamento|The Principle of Reason|1957
11|Identität und Differenz|Identidad y diferencia|Identity and Difference|1957
12|Unterwegs zur Sprache|De camino al habla|On the Way to Language|1959
13|Aus der Erfahrung des Denkens|Desde la experiencia del pensar
14|Zur Sache des Denkens||On Time and Being
15|Seminare|Seminarios
16|Reden und andere Zeugnisse eines Lebensweges
17|Einführung in die phänomenologische Forschung|Introducción a la investigación fenomenológica|Introduction to Phenomenological Research
18|Grundbegriffe der aristotelischen Philosophie||Basic Concepts of Aristotelian Philosophy
19|Platon: Sophistes||Plato's Sophist
20|Prolegomena zur Geschichte des Zeitbegriffs|Prolegómenos para la historia del concepto de tiempo|History of the Concept of Time: Prolegomena
21|Logik. Die Frage nach der Wahrheit|Lógica. La pregunta por la verdad|Logic: The Question of Truth
22|Die Grundbegriffe der antiken Philosophie|Conceptos fundamentales de la filosofía antigua|Basic Concepts of Ancient Philosophy
23|Geschichte der Philosophie von Thomas von Aquin bis Kant
24|Die Grundprobleme der Phänomenologie|Los problemas fundamentales de la fenomenología|The Basic Problems of Phenomenology|1975
25|Phänomenologische Interpretation von Kants Kritik der reinen Vernunft||Phenomenological Interpretation of Kant's Critique of Pure Reason
26|Metaphysische Anfangsgründe der Logik im Ausgang von Leibniz|Principios metafísicos de la lógica|The Metaphysical Foundations of Logic
27|Einleitung in die Philosophie|Introducción a la filosofía|Introduction to Philosophy
28|Der deutsche Idealismus (Fichte, Schelling, Hegel)
29/30|Die Grundbegriffe der Metaphysik. Welt – Endlichkeit – Einsamkeit|Los conceptos fundamentales de la metafísica. Mundo, finitud, soledad|The Fundamental Concepts of Metaphysics: World, Finitude, Solitude|1983
31|Vom Wesen der menschlichen Freiheit. Einleitung in die Philosophie||The Essence of Human Freedom
32|Hegels Phänomenologie des Geistes|La fenomenología del espíritu de Hegel|Hegel's Phenomenology of Spirit
33|Aristoteles, Metaphysik IX, 1–3. Von Wesen und Wirklichkeit der Kraft
34|Vom Wesen der Wahrheit. Zu Platons Höhlengleichnis und Theätet||The Essence of Truth
35|Der Anfang der abendländischen Philosophie
36/37|Sein und Wahrheit|Ser y verdad|Being and Truth
38A|Logik als die Frage nach dem Wesen der Sprache
39|Hölderlins Hymnen »Germanien« und »Der Rhein«|Los himnos de Hölderlin «Germania» y «El Rin»
40|Einführung in die Metaphysik|Introducción a la metafísica|Introduction to Metaphysics|1953
41|Die Frage nach dem Ding|La pregunta por la cosa|What Is a Thing?
42|Schelling: Vom Wesen der menschlichen Freiheit
43|Nietzsche: Der Wille zur Macht als Kunst
44|Nietzsches metaphysische Grundstellung im abendländischen Denken
45|Grundfragen der Philosophie. Ausgewählte »Probleme« der »Logik«
46|Zur Auslegung von Nietzsches II. Unzeitgemäßer Betrachtung
47|Nietzsches Lehre vom Willen zur Macht als Erkenntnis
48|Nietzsche: Der europäische Nihilismus
49|Die Metaphysik des deutschen Idealismus
50|Nietzsches Metaphysik / Einleitung in die Philosophie
51|Grundbegriffe|Conceptos fundamentales|Basic Concepts
52|Hölderlins Hymne »Andenken«
53|Hölderlins Hymne »Der Ister«||Hölderlin's Hymn The Ister
54|Parmenides|Parménides|Parmenides
55|Heraklit|Heráclito|Heraclitus
56/57|Zur Bestimmung der Philosophie
58|Grundprobleme der Phänomenologie (1919/1920)
59|Phänomenologie der Anschauung und des Ausdrucks
60|Phänomenologie des religiösen Lebens|Fenomenología de la vida religiosa|The Phenomenology of Religious Life
61|Phänomenologische Interpretationen zu Aristoteles
62|Phänomenologische Interpretationen ausgewählter Abhandlungen des Aristoteles zu Ontologie und Logik
63|Ontologie. Hermeneutik der Faktizität|Ontología. Hermenéutica de la facticidad|Ontology: The Hermeneutics of Facticity
64|Der Begriff der Zeit|El concepto de tiempo|The Concept of Time
65|Beiträge zur Philosophie (Vom Ereignis)|Aportes a la filosofía (Acerca del evento)|Contributions to Philosophy (Of the Event)|1989
66|Besinnung||Mindfulness
67|Metaphysik und Nihilismus
68|Hegel
69|Die Geschichte des Seyns
70|Über den Anfang
71|Das Ereignis
73|Zum Ereignis-Denken
74|Zum Wesen der Sprache und Zur Frage nach der Kunst
75|Zu Hölderlin – Griechenlandreisen
76|Leitgedanken zur Entstehung der Metaphysik
77|Feldweg-Gespräche
78|Der Spruch des Anaximander
79|Bremer und Freiburger Vorträge||Bremen and Freiburg Lectures
80.1|Vorträge 1915 bis 1932
80.2|Vorträge 1935 bis 1967
81|Gedachtes
82|Zu eigenen Veröffentlichungen
83|Seminare: Platon – Aristoteles – Augustinus
84.1|Seminare: Kant – Leibniz – Schiller (GA 84.1)
84.2|Seminare: Kant – Leibniz – Schiller (GA 84.2)
85|Seminar: Vom Wesen der Sprache
86|Seminare: Hegel – Schelling
87|Nietzsche: Seminare 1937 und 1944
88|Seminare: Die metaphysischen Grundstellungen des abendländischen Denkens / Einübung in das philosophische Denken
89|Zollikoner Seminare|Seminarios de Zollikon|Zollikon Seminars
90|Zu Ernst Jünger
91|Ergänzungen und Denksplitter
94|Überlegungen II–VI
95|Überlegungen VII–XI
96|Überlegungen XII–XV
97|Anmerkungen I–V
98|Anmerkungen VI–IX
99|Vier Hefte I und II
100|Vigiliae und Notturno
101|Winke I und II
102|Vorläufiges I–IV
103|Raum und Zeit – Stimmung und Grundstimmung – Über Marx
104|Gespräche – „Eigentum“. Der Weg zur Sprache – Vier Hefte
105|Vermächtnis der Seinsfrage`.split("\n").map(line=>line.split("|"));

// Spanish editions have their own verified publication dates and ISBNs.
// Do not attach the Spanish ISBN to the original German publication year.
const editions = {
  "3": {year:1981, publisher:"Fondo de Cultura Económica", url:"https://www.fcede.es/site/es/libros/detalles.aspx?id_libro=607", originalYear:1929},
  "24": {year:2000, publisher:"Trotta", isbn:["9788481643992"], url:"https://www.trotta.es/libros/los-problemas-fundamentales-de-la-fenomenologia/9788481643992/", originalYear:1975, compositionYear:1927},
  "40": {year:1995, publisher:"Gedisa", isbn:["9788474324211"], url:"https://catalogo.upsa.es/cgi-bin/koha/opac-detail.pl?biblionumber=61663", originalYear:1953, compositionYear:1935}
};

export const HEIDEGGER_BIBLIOGRAPHY = volumes.map(([volume,german,spanish,english,year])=>{
  const edition=editions[volume];
  const title=edition?spanish:german;
  const canonical=edition?.url||PLAN;
  const alternativeTitles=[german,spanish,english,...(volume==="2"?["El ser y el tiempo"]:[]),...(volume==="24"?["Basic Problems of Phenomenology"]:[])].filter(t=>t&&t!==title);
  return {
    id:"curated:martin-heidegger:ga-"+volume.replace(/\//g,"-"),
    title,year:edition?.year||(year?Number(year):null),
    originalYear:edition?.originalYear||(year?Number(year):null),
    compositionYear:edition?.compositionYear||null,
    collection:"Gesamtausgabe", volume, type:"book", language:edition?"es":"de",
    authors:[{id:"https://openalex.org/"+HEIDEGGER_OPENALEX_ID,name:"Martin Heidegger",wikidataId:HEIDEGGER_WIKIDATA_ID}],
    doi:null,isbn:edition?.isbn||[],journal:null,publisher:edition?.publisher||"Vittorio Klostermann",
    abstract:null,topics:[],philosophers:[],traditions:[],
    providers:["Bibliografía verificada"],
    sourceRecords:[PLAN,...(spanish?[SOCIETY]:[]),...(edition?[edition.url]:[])].map(url=>({provider:"Bibliografía verificada",sourceId:url,query:"Martin Heidegger",queryType:"author",queryWeight:1,reviewed:true,evidenceLevel:"bibliographic-catalogue"})),
    matchedQueries:[],relevanceScore:100,relevanceLevel:"Autor",metadataConfidence:100,
    openAccess:null,urls:{canonical,doi:null,openAccess:null},institutionalLinks:[],
    retrievalMode:"author-curated",metadataAuthority:"curated",reviewed:true,
    authorIdentity:{exact:true,evidence:"curated-historical-authority",wikidataId:HEIDEGGER_WIKIDATA_ID},
    attributionEvidence:"curated-historical-authority",bibliographicRole:"autoría",
    alternativeTitles:[...new Set(alternativeTitles)],
    notes:"Gesamtausgabe · GA "+volume+(edition?" · Edición española contrastada":" · Registro del plan editorial; disponibilidad de texto no verificada")
  };
});
