// Emoji, kaomoji and symbols of the search (":" in the field). Loaded only then.
// One per line: what is inserted | English name, more words | Spanish name, more words.
// A "+" right after an emoji: it takes a skin tone.
export const EMOJI = `
😀|grinning face, smile happy|cara sonriente, feliz alegre
😃|smiley face, happy joy|cara feliz, alegría sonrisa
😄|smiling eyes, happy laugh|ojos sonrientes, feliz risa
😁|beaming face, grin teeth|sonrisa radiante, dientes contento
😆|grinning squinting, laugh haha|cara riendo, risa jaja
😅|sweat smile, relief nervous|sonrisa con sudor, alivio nervios
🤣|rolling on the floor laughing, rofl lol laugh|revolcarse de risa, carcajada jaja
😂|face with tears of joy, laugh lol|llorar de risa, risa carcajada jaja
🙂|slightly smiling face, ok|sonrisa leve, bien
🙃|upside down face, irony sarcasm|cara al revés, ironía sarcasmo
🫠|melting face, hot embarrassed|cara derritiéndose, calor vergüenza
😉|winking face, wink flirt|guiño, coqueteo complicidad
😊|smiling face with blush, happy shy|cara sonrojada, feliz tímido
😇|smiling face with halo, angel innocent|cara con aureola, ángel inocente
🥰|smiling face with hearts, love adore|cara con corazones, amor cariño
😍|heart eyes, love crush|ojos de corazón, amor enamorado
🤩|star struck, excited wow|ojos de estrella, emocionado asombro
😘|face blowing a kiss, love|beso con corazón, amor cariño
😗|kissing face, kiss|cara besando, beso
☺️|smiling face, calm pleased|cara complacida, tranquilo contento
😚|kissing with closed eyes, kiss|beso con ojos cerrados, cariño
😙|kissing with smiling eyes, kiss whistle|beso sonriente, silbar
🥲|smiling face with tear, grateful moved|sonrisa con lágrima, conmovido
😋|face savoring food, yummy delicious|saboreando, rico delicioso
😛|face with tongue, playful|sacar la lengua, broma
😜|winking face with tongue, joke|guiño con lengua, chiste broma
🤪|zany face, crazy goofy|cara alocada, loco chiflado
😝|squinting face with tongue, gross fun|lengua y ojos cerrados, asco diversión
🤑|money mouth face, rich dollar|cara de dinero, rico plata
🤗|hugging face, hug|abrazo, abrazar cariño
🤭|hand over mouth, oops giggle|mano en la boca, ups risita
🫢|open eyes and hand over mouth, shock gasp|boca tapada con ojos abiertos, sorpresa
🫣|peeking eye, shy scared|espiando, miedo timidez
🤫|shushing face, quiet secret|silencio, secreto callar
🤔|thinking face, hmm wonder|pensando, duda mmm
🫡|saluting face, yes sir|saludo militar, a la orden
🤐|zipper mouth face, secret|boca con cremallera, secreto
🤨|raised eyebrow, suspicious doubt|ceja levantada, sospecha duda
😐|neutral face, meh|cara neutra, sin expresión
😑|expressionless face, blank|cara inexpresiva, hartazgo
😶|face without mouth, speechless|cara sin boca, sin palabras
🫥|dotted line face, invisible|cara punteada, invisible
😶‍🌫️|face in clouds, foggy confused|cara en las nubes, distraído
😏|smirking face, smug|sonrisa pícara, presumido
😒|unamused face, annoyed|cara de fastidio, molesto aburrido
🙄|rolling eyes, whatever|ojos en blanco, da igual
😬|grimacing face, awkward|mueca, incómodo nervios
😮‍💨|face exhaling, sigh relief|suspiro, alivio cansancio
🤥|lying face, liar pinocchio|mentiroso, nariz de pinocho
🫨|shaking face, shock vibrate|cara temblando, impacto
😌|relieved face, calm|aliviado, tranquilo en paz
😔|pensive face, sad|pensativo, triste
😪|sleepy face, tired|con sueño, cansado
🤤|drooling face, hungry want|babeando, hambre antojo
😴|sleeping face, zzz sleep|durmiendo, sueño dormir
😷|face with medical mask, sick|con mascarilla, enfermo barbijo
🤒|face with thermometer, fever ill|con termómetro, fiebre enfermo
🤕|face with head bandage, hurt|cabeza vendada, herido golpe
🤢|nauseated face, gross|náuseas, asco
🤮|vomiting face, puke|vomitando, vómito
🤧|sneezing face, cold flu|estornudando, resfrío gripe
🥵|hot face, heat sweating|cara con calor, acalorado
🥶|cold face, freezing|cara helada, frío congelado
🥴|woozy face, dizzy drunk|cara mareada, borracho
😵|dizzy face, knocked out|mareado, noqueado
😵‍💫|face with spiral eyes, hypnotized|ojos en espiral, hipnotizado
🤯|exploding head, mind blown|cabeza explotando, alucinante
🤠|cowboy hat face, yeehaw|vaquero, sombrero
🥳|partying face, celebrate birthday|cara de fiesta, celebrar cumpleaños
🥸|disguised face, incognito|disfrazado, incógnito
😎|smiling face with sunglasses, cool|con gafas de sol, genial
🤓|nerd face, geek glasses|cerebrito, nerd lentes
🧐|face with monocle, inspect|con monóculo, examinar
😕|confused face, unsure|confundido, inseguro
🫤|diagonal mouth face, skeptical|boca torcida, escéptico
😟|worried face, concern|preocupado, inquietud
🙁|slightly frowning face, sad|cara algo triste, pena
☹️|frowning face, unhappy|cara triste, disgusto
😮|face with open mouth, surprise|boca abierta, sorpresa
😯|hushed face, stunned|estupefacto, callado
😲|astonished face, wow|asombrado, impresionado
😳|flushed face, embarrassed|sonrojado, vergüenza
🥺|pleading face, puppy eyes please|cara suplicante, por favor ojitos
🥹|face holding back tears, moved proud|aguantando las lágrimas, emocionado orgullo
😦|frowning with open mouth, dismay|cara de desazón, consternado
😧|anguished face, pain|angustiado, dolor
😨|fearful face, scared|asustado, miedo
😰|anxious face with sweat, nervous|ansioso con sudor, angustia
😥|sad but relieved face, phew|triste pero aliviado, uf
😢|crying face, sad tear|llorando, triste lágrima
😭|loudly crying face, sob cry|llanto fuerte, llorar pena
😱|screaming in fear, horror|grito de miedo, terror
😖|confounded face, frustrated|frustrado, agobiado
😣|persevering face, struggle|esforzándose, aguantar
😞|disappointed face, sad|decepcionado, desilusión
😓|downcast face with sweat, work|cabizbajo con sudor, esfuerzo
😩|weary face, exhausted|agotado, hastío
😫|tired face, fed up|cansadísimo, harto
🥱|yawning face, bored sleepy|bostezo, aburrido sueño
😤|face with steam from nose, proud angry|resoplando, orgullo enojo
😡|enraged face, angry mad|furioso, enojado rabia
😠|angry face, annoyed|enojado, molesto
🤬|face with symbols on mouth, swearing|diciendo groserías, insultos
😈|smiling face with horns, devil naughty|diablillo sonriente, travieso
👿|angry face with horns, devil|demonio enojado, diablo
💀|skull, dead dying|calavera, muerto muerte
☠️|skull and crossbones, poison danger|calavera con huesos, veneno peligro
💩|pile of poo, poop|caca, popó
🤡|clown face, joke|payaso, broma
👹|ogre, monster|ogro, monstruo
👺|goblin, mask monster|duende japonés, máscara
👻|ghost, boo halloween|fantasma, susto
👽|alien, ufo extraterrestrial|extraterrestre, alienígena ovni
👾|alien monster, game arcade|marcianito, videojuego
🤖|robot, bot machine|robot, máquina
😺|grinning cat, happy|gato sonriente, feliz
😸|grinning cat with smiling eyes, joy|gato alegre, contento
😹|cat with tears of joy, laugh|gato llorando de risa, carcajada
😻|cat with heart eyes, love|gato enamorado, amor
😼|cat with wry smile, smirk|gato pícaro, ironía
😽|kissing cat, kiss|gato besando, beso
🙀|weary cat, shocked|gato asustado, sorpresa
😿|crying cat, sad|gato llorando, triste
😾|pouting cat, angry|gato enojado, enfado
🙈|see no evil monkey, shy|mono que no ve, vergüenza
🙉|hear no evil monkey, ignore|mono que no oye, ignorar
🙊|speak no evil monkey, secret|mono que no habla, secreto
💌|love letter, mail romance|carta de amor, sobre romance
💘|heart with arrow, cupid love|corazón con flecha, cupido amor
💝|heart with ribbon, gift valentine|corazón con lazo, regalo
💖|sparkling heart, love shine|corazón brillante, amor destellos
💗|growing heart, love|corazón creciente, cariño
💓|beating heart, pulse|corazón latiendo, latido
💞|revolving hearts, love|corazones girando, amor
💕|two hearts, love|dos corazones, cariño
💟|heart decoration, love|adorno de corazón, amor
❣️|heart exclamation, love|exclamación de corazón, énfasis
💔|broken heart, sad breakup|corazón roto, ruptura tristeza
❤️‍🔥|heart on fire, passion|corazón en llamas, pasión
❤️‍🩹|mending heart, healing recover|corazón vendado, sanar recuperación
❤️|red heart, love like|corazón rojo, amor me encanta
🩷|pink heart, love|corazón rosa, cariño
🧡|orange heart, love|corazón naranja, amistad
💛|yellow heart, friendship|corazón amarillo, amistad
💚|green heart, nature|corazón verde, naturaleza
💙|blue heart, trust|corazón azul, confianza
🩵|light blue heart, calm|corazón celeste, calma
💜|purple heart, love|corazón morado, violeta
🤎|brown heart, love|corazón marrón, café
🖤|black heart, dark|corazón negro, luto
🩶|grey heart, neutral|corazón gris, neutral
🤍|white heart, pure|corazón blanco, pureza
💋|kiss mark, lips|marca de beso, labios
💯|hundred points, perfect score|cien puntos, perfecto
💢|anger symbol, mad|símbolo de enojo, rabia
💥|collision, boom explosion|choque, explosión bum
💫|dizzy star, sparkle|estrella mareada, destello
💦|sweat droplets, water splash|gotas de sudor, agua salpicar
💨|dashing away, wind fast|salir corriendo, viento rápido
🕳️|hole, pit|agujero, hoyo
💬|speech balloon, chat message|globo de diálogo, chat mensaje
👁️‍🗨️|eye in speech bubble, witness|ojo en globo de diálogo, testigo
🗨️|left speech bubble, talk|globo a la izquierda, hablar
🗯️|right anger bubble, shout|globo de enojo, gritar
💭|thought balloon, thinking|globo de pensamiento, pensar
💤|zzz, sleep|zzz, sueño dormir
👋+|waving hand, hello bye|mano saludando, hola adiós chao
🤚+|raised back of hand, stop|dorso de la mano, alto
🖐️+|hand with fingers splayed, five|mano abierta con dedos, cinco
✋+|raised hand, stop high five|mano levantada, alto choca
🖖+|vulcan salute, spock|saludo vulcano, larga vida
🫱+|rightwards hand, offer|mano hacia la derecha, ofrecer
🫲+|leftwards hand, offer|mano hacia la izquierda, ofrecer
🫳+|palm down hand, drop|palma hacia abajo, soltar
🫴+|palm up hand, give catch|palma hacia arriba, dar recibir
🫷+|leftwards pushing hand, stop|empujar a la izquierda, frenar
🫸+|rightwards pushing hand, wait|empujar a la derecha, esperar
👌+|ok hand, perfect fine|gesto ok, perfecto
🤌+|pinched fingers, what italian|dedos juntos, qué italiano
🤏+|pinching hand, small little|pellizco, poquito pequeño
✌️+|victory hand, peace|señal de victoria, paz
🤞+|crossed fingers, luck hope|dedos cruzados, suerte ojalá
🫰+|hand with index finger and thumb crossed, finger heart money|corazón con los dedos, dinero
🤟+|love you gesture, ily|gesto de te quiero, amor
🤘+|sign of the horns, rock metal|cuernos de rock, metal
🤙+|call me hand, shaka hang loose|llámame, teléfono relajado
👈+|pointing left, direction|señalar a la izquierda, dirección
👉+|pointing right, direction|señalar a la derecha, dirección
👆+|pointing up backhand, above|señalar arriba, encima
🖕+|middle finger, rude|dedo medio, grosería
👇+|pointing down, below|señalar abajo, debajo
☝️+|index pointing up, one attention|índice arriba, uno atención
🫵+|pointing at the viewer, you|señalar al frente, tú vos
👍+|thumbs up, like yes ok approve|pulgar arriba, me gusta sí vale bien
👎+|thumbs down, dislike no|pulgar abajo, no me gusta mal
✊+|raised fist, power solidarity|puño en alto, fuerza
👊+|oncoming fist, punch bump|puñetazo, golpe choque de puños
🤛+|left facing fist, bump|puño hacia la izquierda, choque
🤜+|right facing fist, bump|puño hacia la derecha, choque
👏+|clapping hands, applause bravo|aplausos, bravo felicidades
🙌+|raising hands, hooray celebrate|manos arriba, hurra celebrar
🫶+|heart hands, love|manos en forma de corazón, amor
👐+|open hands, hug|manos abiertas, abrazo
🤲+|palms up together, pray offer|palmas juntas hacia arriba, ofrenda
🤝+|handshake, deal agreement|apretón de manos, trato acuerdo
🙏+|folded hands, thanks please pray|manos juntas, gracias por favor rezar
✍️+|writing hand, write|mano escribiendo, escribir
💅+|nail polish, manicure sassy|pintarse las uñas, manicura
🤳+|selfie, phone camera|selfi, autofoto
💪+|flexed biceps, strong muscle gym|bíceps, fuerza músculo gimnasio
🦾|mechanical arm, prosthetic|brazo mecánico, prótesis
🦿|mechanical leg, prosthetic|pierna mecánica, prótesis
🦵+|leg, kick limb|pierna, patada
🦶+|foot, step kick|pie, pisada
👂+|ear, hear listen|oreja, oír escuchar
🦻+|ear with hearing aid, deaf|oreja con audífono, sordera
👃+|nose, smell|nariz, oler
🧠|brain, smart mind|cerebro, mente inteligente
🫀|anatomical heart, organ|corazón anatómico, órgano
🫁|lungs, breathe|pulmones, respirar
🦷|tooth, dentist|diente, dentista muela
🦴|bone, skeleton|hueso, esqueleto
👀|eyes, look see|ojos, mirar ver
👁️|eye, watch|ojo, vista
👅|tongue, taste|lengua, sabor
👄|mouth, lips|boca, labios
🫦|biting lip, flirt nervous|labio mordido, coqueteo nervios
👶+|baby, infant|bebé, niño pequeño
🧒+|child, kid|criatura, peque
👦+|boy, kid son|niño, chico hijo
👧+|girl, kid daughter|niña, chica hija
🧑+|person, adult|persona, adulto
👱+|person with blond hair, blonde|persona rubia, pelo claro
👨+|man, male dad|hombre, señor varón
🧔+|person with beard, facial hair|persona con barba, barbudo
🧔‍♂️+|man with beard, facial hair|hombre con barba, barbudo
🧔‍♀️+|woman with beard, facial hair|mujer con barba, barbuda
👨‍🦰+|man with red hair, ginger|hombre pelirrojo, colorado
👨‍🦱+|man with curly hair, curls|hombre con rizos, crespo
👨‍🦳+|man with white hair, grey|hombre canoso, canas
👨‍🦲+|bald man, no hair|hombre calvo, pelado
👩+|woman, female mom lady|mujer, señora dama
👩‍🦰+|woman with red hair, ginger|mujer pelirroja, colorada
🧑‍🦰+|person with red hair, ginger|persona pelirroja, colorado
👩‍🦱+|woman with curly hair, curls|mujer con rizos, crespa
🧑‍🦱+|person with curly hair, curls|persona con rizos, crespo
👩‍🦳+|woman with white hair, grey|mujer canosa, canas
🧑‍🦳+|person with white hair, grey|persona canosa, canas
👩‍🦲+|bald woman, no hair|mujer calva, pelada
🧑‍🦲+|bald person, no hair|persona calva, pelado
👱‍♀️+|woman with blond hair, blonde|mujer rubia, güera
👱‍♂️+|man with blond hair, blond|hombre rubio, güero
🧓+|older person, elderly|persona mayor, anciano
👴+|old man, grandpa|anciano, abuelo
👵+|old woman, grandma|anciana, abuela
🙍+|person frowning, sad|persona frunciendo el ceño, disgusto
🙍‍♂️+|man frowning, sad|hombre frunciendo el ceño, disgusto
🙍‍♀️+|woman frowning, sad|mujer frunciendo el ceño, disgusto
🙎+|person pouting, upset|persona haciendo pucheros, enfado
🙎‍♂️+|man pouting, upset|hombre haciendo pucheros, enfado
🙎‍♀️+|woman pouting, upset|mujer haciendo pucheros, enfado
🙅+|person gesturing no, forbidden|persona diciendo no, prohibido
🙅‍♂️+|man gesturing no, forbidden|hombre diciendo no, negar
🙅‍♀️+|woman gesturing no, forbidden|mujer diciendo no, negar
🙆+|person gesturing ok, yes|persona haciendo ok, de acuerdo
🙆‍♂️+|man gesturing ok, yes|hombre haciendo ok, de acuerdo
🙆‍♀️+|woman gesturing ok, yes|mujer haciendo ok, de acuerdo
💁+|person tipping hand, information sassy|persona de información, mostrar
💁‍♂️+|man tipping hand, information|hombre de información, mostrar
💁‍♀️+|woman tipping hand, information|mujer de información, mostrar
🙋+|person raising hand, question me|persona levantando la mano, yo pregunta
🙋‍♂️+|man raising hand, question me|hombre levantando la mano, yo pregunta
🙋‍♀️+|woman raising hand, question me|mujer levantando la mano, yo pregunta
🧏+|deaf person, hearing|persona sorda, señas
🧏‍♂️+|deaf man, hearing|hombre sordo, señas
🧏‍♀️+|deaf woman, hearing|mujer sorda, señas
🙇+|person bowing, sorry respect|persona haciendo reverencia, perdón respeto
🙇‍♂️+|man bowing, sorry respect|hombre haciendo reverencia, perdón
🙇‍♀️+|woman bowing, sorry respect|mujer haciendo reverencia, perdón
🤦+|person facepalming, frustration|persona con la mano en la cara, no puede ser
🤦‍♂️+|man facepalming, frustration|hombre con la mano en la cara, no puede ser
🤦‍♀️+|woman facepalming, frustration|mujer con la mano en la cara, no puede ser
🤷+|person shrugging, dunno|persona encogiéndose de hombros, no sé
🤷‍♂️+|man shrugging, dunno|hombre encogiéndose de hombros, no sé
🤷‍♀️+|woman shrugging, dunno|mujer encogiéndose de hombros, no sé
🧑‍⚕️+|health worker, doctor nurse|personal sanitario, médico enfermería
👨‍⚕️+|man health worker, doctor|médico, doctor
👩‍⚕️+|woman health worker, doctor|médica, doctora
🧑‍🎓+|student, graduate|estudiante, graduación
👨‍🎓+|man student, graduate|alumno, graduado
👩‍🎓+|woman student, graduate|alumna, graduada
🧑‍🏫+|teacher, professor|docente, profesorado
👨‍🏫+|man teacher, professor|profesor, maestro
👩‍🏫+|woman teacher, professor|profesora, maestra
🧑‍⚖️+|judge, law|judicatura, justicia
👨‍⚖️+|man judge, law|juez, justicia
👩‍⚖️+|woman judge, law|jueza, justicia
🧑‍🌾+|farmer, agriculture|agricultor, campo
👨‍🌾+|man farmer, agriculture|granjero, campesino
👩‍🌾+|woman farmer, agriculture|granjera, campesina
🧑‍🍳+|cook, chef kitchen|chef, cocina
👨‍🍳+|man cook, chef|cocinero, cocina
👩‍🍳+|woman cook, chef|cocinera, cocina
🧑‍🔧+|mechanic, repair|mecánico, reparación
👨‍🔧+|man mechanic, repair|hombre mecánico, taller
👩‍🔧+|woman mechanic, repair|mecánica, taller
🧑‍🏭+|factory worker, industry|operario, fábrica
👨‍🏭+|man factory worker, welder|obrero industrial, soldador
👩‍🏭+|woman factory worker, welder|obrera industrial, soldadora
🧑‍💼+|office worker, business|oficinista, negocios
👨‍💼+|man office worker, business|hombre de negocios, ejecutivo
👩‍💼+|woman office worker, business|mujer de negocios, ejecutiva
🧑‍🔬+|scientist, lab research|científico, laboratorio
👨‍🔬+|man scientist, lab|hombre científico, investigador
👩‍🔬+|woman scientist, lab|científica, investigadora
🧑‍💻+|technologist, developer coder computer|tecnólogo, programador computadora
👨‍💻+|man technologist, developer|programador, informático
👩‍💻+|woman technologist, developer|programadora, informática
🧑‍🎤+|singer, rock star|cantante, estrella
👨‍🎤+|man singer, rock star|hombre cantante, músico
👩‍🎤+|woman singer, rock star|mujer cantante, música
🧑‍🎨+|artist, painter|artista, pintura
👨‍🎨+|man artist, painter|pintor, arte
👩‍🎨+|woman artist, painter|pintora, arte
🧑‍✈️+|pilot, plane|piloto, avión
👨‍✈️+|man pilot, plane|hombre piloto, aviador
👩‍✈️+|woman pilot, plane|mujer piloto, aviadora
🧑‍🚀+|astronaut, space|astronauta, espacio
👨‍🚀+|man astronaut, space|hombre astronauta, cosmonauta
👩‍🚀+|woman astronaut, space|mujer astronauta, cosmonauta
🧑‍🚒+|firefighter, fireman|bombero, emergencia
👨‍🚒+|man firefighter, fireman|hombre bombero, rescate
👩‍🚒+|woman firefighter, firewoman|bombera, rescate
👮+|police officer, cop|policía, agente
👮‍♂️+|man police officer, cop|hombre policía, oficial
👮‍♀️+|woman police officer, cop|mujer policía, oficial
🕵️+|detective, spy search|detective, espía investigar
🕵️‍♂️+|man detective, spy|hombre detective, investigador
🕵️‍♀️+|woman detective, spy|mujer detective, investigadora
💂+|guard, soldier|guardia, centinela
💂‍♂️+|man guard, soldier|hombre guardia, soldado
💂‍♀️+|woman guard, soldier|mujer guardia, soldada
🥷+|ninja, stealth|ninja, sigilo
👷+|construction worker, builder|obrero de construcción, albañil
👷‍♂️+|man construction worker, builder|hombre albañil, casco
👷‍♀️+|woman construction worker, builder|mujer albañil, casco
🫅+|person with crown, monarch|persona con corona, monarca
🤴+|prince, royal|príncipe, realeza
👸+|princess, royal|princesa, realeza
👳+|person wearing turban, headwear|persona con turbante, tocado
👳‍♂️+|man wearing turban, headwear|hombre con turbante, tocado
👳‍♀️+|woman wearing turban, headwear|mujer con turbante, tocado
👲+|person with skullcap, hat|persona con gorro chino, casquete
🧕+|woman with headscarf, hijab|mujer con pañuelo, hiyab
🤵+|person in tuxedo, wedding|persona con esmoquin, boda
🤵‍♂️+|man in tuxedo, groom|hombre con esmoquin, novio
🤵‍♀️+|woman in tuxedo, wedding|mujer con esmoquin, boda
👰+|person with veil, wedding|persona con velo, boda
👰‍♂️+|man with veil, wedding|hombre con velo, boda
👰‍♀️+|woman with veil, bride|mujer con velo, novia
🤰+|pregnant woman, baby|mujer embarazada, bebé
🫃+|pregnant man, belly|hombre embarazado, barriga
🫄+|pregnant person, belly|persona embarazada, barriga
🤱+|breast feeding, baby|amamantar, lactancia
👩‍🍼+|woman feeding baby, bottle|mujer alimentando bebé, biberón
👨‍🍼+|man feeding baby, bottle|hombre alimentando bebé, mamadera
🧑‍🍼+|person feeding baby, bottle|persona alimentando bebé, biberón
👼+|baby angel, cherub|angelito, querubín
🎅+|santa claus, christmas|papá noel, navidad santa
🤶+|mrs claus, christmas|mamá noel, navidad
🧑‍🎄+|mx claus, christmas|persona navideña, navidad
🦸+|superhero, power|superhéroe, poder
🦸‍♂️+|man superhero, power|hombre superhéroe, héroe
🦸‍♀️+|woman superhero, power|superheroína, heroína
🦹+|supervillain, evil|supervillano, maldad
🦹‍♂️+|man supervillain, evil|hombre villano, malvado
🦹‍♀️+|woman supervillain, evil|villana, malvada
🧙+|mage, wizard magic|mago, magia hechicería
🧙‍♂️+|man mage, wizard|hechicero, brujo
🧙‍♀️+|woman mage, witch|hechicera, bruja
🧚+|fairy, magic|ser feérico, magia
🧚‍♂️+|man fairy, magic|hombre hada, duendecillo
🧚‍♀️+|woman fairy, magic|hada, cuento
🧛+|vampire, dracula|vampiro, drácula
🧛‍♂️+|man vampire, dracula|hombre vampiro, colmillos
🧛‍♀️+|woman vampire, dracula|vampiresa, colmillos
🧜+|merperson, sea|ser del mar, sirénido
🧜‍♂️+|merman, sea|tritón, mar
🧜‍♀️+|mermaid, sea|sirena, mar
🧝+|elf, fantasy|elfo, fantasía
🧝‍♂️+|man elf, fantasy|hombre elfo, orejas
🧝‍♀️+|woman elf, fantasy|elfa, orejas
🧞|genie, wish lamp|genio, deseo lámpara
🧞‍♂️|man genie, wish|hombre genio, lámpara
🧞‍♀️|woman genie, wish|mujer genio, lámpara
🧟|zombie, undead|zombi, muerto viviente
🧟‍♂️|man zombie, undead|hombre zombi, apocalipsis
🧟‍♀️|woman zombie, undead|mujer zombi, apocalipsis
🧌|troll, monster|trol, monstruo
💆+|person getting massage, relax spa|persona recibiendo masaje, relajación
💆‍♂️+|man getting massage, relax|hombre recibiendo masaje, spa
💆‍♀️+|woman getting massage, relax|mujer recibiendo masaje, spa
💇+|person getting haircut, salon|persona cortándose el pelo, peluquería
💇‍♂️+|man getting haircut, barber|hombre cortándose el pelo, barbería
💇‍♀️+|woman getting haircut, salon|mujer cortándose el pelo, salón
🚶+|person walking, walk|persona caminando, andar
🚶‍♂️+|man walking, walk|hombre caminando, paseo
🚶‍♀️+|woman walking, walk|mujer caminando, paseo
🧍+|person standing, stand|persona de pie, parado
🧍‍♂️+|man standing, stand|hombre de pie, parado
🧍‍♀️+|woman standing, stand|mujer de pie, parada
🧎+|person kneeling, knees|persona arrodillada, de rodillas
🧎‍♂️+|man kneeling, knees|hombre arrodillado, de rodillas
🧎‍♀️+|woman kneeling, knees|mujer arrodillada, de rodillas
🧑‍🦯+|person with white cane, blind|persona con bastón, ciego
👨‍🦯+|man with white cane, blind|hombre con bastón, ciego
👩‍🦯+|woman with white cane, blind|mujer con bastón, ciega
🧑‍🦼+|person in motorized wheelchair, access|persona en silla eléctrica, accesibilidad
👨‍🦼+|man in motorized wheelchair, access|hombre en silla eléctrica, accesibilidad
👩‍🦼+|woman in motorized wheelchair, access|mujer en silla eléctrica, accesibilidad
🧑‍🦽+|person in manual wheelchair, access|persona en silla de ruedas, accesibilidad
👨‍🦽+|man in manual wheelchair, access|hombre en silla de ruedas, accesibilidad
👩‍🦽+|woman in manual wheelchair, access|mujer en silla de ruedas, accesibilidad
🏃+|person running, run exercise|persona corriendo, correr deporte
🏃‍♂️+|man running, run|hombre corriendo, maratón
🏃‍♀️+|woman running, run|mujer corriendo, maratón
💃+|woman dancing, dance party|mujer bailando, baile fiesta
🕺+|man dancing, dance party|hombre bailando, baile fiesta
🕴️+|person in suit levitating, business|persona de traje flotando, levitar
👯|people with bunny ears, party|personas con orejas de conejo, fiesta
👯‍♂️|men with bunny ears, party|hombres con orejas de conejo, fiesta
👯‍♀️|women with bunny ears, party|mujeres con orejas de conejo, fiesta
🧖+|person in steamy room, sauna|persona en sauna, vapor
🧖‍♂️+|man in steamy room, sauna|hombre en sauna, vapor
🧖‍♀️+|woman in steamy room, sauna|mujer en sauna, vapor
🧗+|person climbing, climb|persona escalando, escalada
🧗‍♂️+|man climbing, climb|hombre escalando, montaña
🧗‍♀️+|woman climbing, climb|mujer escalando, montaña
🤺|person fencing, sword|persona haciendo esgrima, espada
🏇+|horse racing, jockey|carrera de caballos, jinete
⛷️|skier, ski snow|esquiador, esquí nieve
🏂+|snowboarder, snow|snowboard, nieve
🏌️+|person golfing, golf|persona jugando golf, hoyo
🏌️‍♂️+|man golfing, golf|hombre golfista, palo
🏌️‍♀️+|woman golfing, golf|mujer golfista, palo
🏄+|person surfing, surf wave|persona surfeando, ola
🏄‍♂️+|man surfing, surf|hombre surfista, mar
🏄‍♀️+|woman surfing, surf|mujer surfista, mar
🚣+|person rowing boat, row|persona remando, bote
🚣‍♂️+|man rowing boat, row|hombre remando, remo
🚣‍♀️+|woman rowing boat, row|mujer remando, remo
🏊+|person swimming, swim pool|persona nadando, natación piscina
🏊‍♂️+|man swimming, swim|hombre nadando, nadador
🏊‍♀️+|woman swimming, swim|mujer nadando, nadadora
⛹️+|person bouncing ball, basketball|persona botando un balón, baloncesto
⛹️‍♂️+|man bouncing ball, basketball|hombre con balón, básquet
⛹️‍♀️+|woman bouncing ball, basketball|mujer con balón, básquet
🏋️+|person lifting weights, gym|persona levantando pesas, gimnasio
🏋️‍♂️+|man lifting weights, gym|hombre levantando pesas, pesista
🏋️‍♀️+|woman lifting weights, gym|mujer levantando pesas, pesista
🚴+|person biking, bicycle cycling|persona en bicicleta, ciclismo
🚴‍♂️+|man biking, cycling|hombre en bicicleta, ciclista
🚴‍♀️+|woman biking, cycling|mujer en bicicleta, ciclista
🚵+|person mountain biking, mtb|persona en bici de montaña, ciclismo
🚵‍♂️+|man mountain biking, mtb|hombre en bici de montaña, sendero
🚵‍♀️+|woman mountain biking, mtb|mujer en bici de montaña, sendero
🤸+|person cartwheeling, gymnastics|persona dando volteretas, gimnasia
🤸‍♂️+|man cartwheeling, gymnastics|hombre gimnasta, voltereta
🤸‍♀️+|woman cartwheeling, gymnastics|mujer gimnasta, voltereta
🤼|people wrestling, fight|personas luchando, lucha
🤼‍♂️|men wrestling, fight|hombres luchando, lucha libre
🤼‍♀️|women wrestling, fight|mujeres luchando, lucha libre
🤽+|person playing water polo, pool|persona jugando waterpolo, piscina
🤽‍♂️+|man playing water polo, pool|hombre waterpolista, agua
🤽‍♀️+|woman playing water polo, pool|mujer waterpolista, agua
🤾+|person playing handball, ball|persona jugando balonmano, pelota
🤾‍♂️+|man playing handball, ball|hombre jugando balonmano, handball
🤾‍♀️+|woman playing handball, ball|mujer jugando balonmano, handball
🤹+|person juggling, multitask|persona haciendo malabares, multitarea
🤹‍♂️+|man juggling, multitask|hombre malabarista, circo
🤹‍♀️+|woman juggling, multitask|mujer malabarista, circo
🧘+|person in lotus position, yoga meditation|persona en posición de loto, yoga meditación
🧘‍♂️+|man in lotus position, yoga|hombre meditando, calma
🧘‍♀️+|woman in lotus position, yoga|mujer meditando, calma
🛀+|person taking bath, bathtub|persona bañándose, bañera
🛌+|person in bed, sleep rest|persona en la cama, descanso
🧑‍🤝‍🧑|people holding hands, friends|personas de la mano, amistad
👭+|women holding hands, friends|mujeres de la mano, amigas
👫+|woman and man holding hands, couple|mujer y hombre de la mano, pareja
👬+|men holding hands, friends|hombres de la mano, amigos
💏+|kiss couple, love|pareja besándose, amor
👩‍❤️‍💋‍👨|kiss woman and man, love|beso de mujer y hombre, pareja
👨‍❤️‍💋‍👨|kiss two men, love|beso de dos hombres, pareja
👩‍❤️‍💋‍👩|kiss two women, love|beso de dos mujeres, pareja
💑+|couple with heart, love|pareja con corazón, enamorados
👩‍❤️‍👨|couple woman and man, love|pareja de mujer y hombre, amor
👨‍❤️‍👨|couple two men, love|pareja de dos hombres, amor
👩‍❤️‍👩|couple two women, love|pareja de dos mujeres, amor
👪|family, parents children|familia, padres hijos
👨‍👩‍👦|family with a son, parents|familia con un hijo, padres
👨‍👩‍👧|family with a daughter, parents|familia con una hija, padres
👨‍👩‍👧‍👦|family with two children, parents|familia con dos hijos, padres
👩‍👦|single mother, son|madre con hijo, mamá
👨‍👧|single father, daughter|padre con hija, papá
🗣️|speaking head, talk voice|cabeza hablando, voz
👤|bust in silhouette, user profile|silueta, usuario perfil
👥|busts in silhouette, users group|siluetas, usuarios grupo
🫂|people hugging, hug comfort|personas abrazándose, consuelo abrazo
👣|footprints, steps|huellas, pisadas
🐵|monkey face, animal|cara de mono, animal
🐒|monkey, animal|mono, simio
🦍|gorilla, ape|gorila, simio
🦧|orangutan, ape|orangután, simio
🐶|dog face, puppy pet|cara de perro, cachorro mascota
🐕|dog, pet|perro, can mascota
🦮|guide dog, blind|perro guía, lazarillo
🐕‍🦺|service dog, assistance|perro de servicio, asistencia
🐩|poodle, dog|caniche, perro
🐺|wolf, animal|lobo, animal
🦊|fox, animal|zorro, astuto
🦝|raccoon, animal|mapache, animal
🐱|cat face, kitten pet|cara de gato, gatito mascota
🐈|cat, pet|gato, felino
🐈‍⬛|black cat, luck|gato negro, suerte
🦁|lion, king|león, rey
🐯|tiger face, animal|cara de tigre, felino
🐅|tiger, animal|tigre, rayas
🐆|leopard, animal|leopardo, jaguar
🐴|horse face, animal|cara de caballo, animal
🫎|moose, animal|alce, cornamenta
🫏|donkey, mule|burro, asno
🐎|horse, racing|caballo, carrera
🦄|unicorn, magic|unicornio, magia
🦓|zebra, stripes|cebra, rayas
🦌|deer, animal|ciervo, venado
🦬|bison, buffalo|bisonte, búfalo
🐮|cow face, animal|cara de vaca, animal
🐂|ox, bull|buey, toro
🐃|water buffalo, animal|búfalo de agua, animal
🐄|cow, milk|vaca, leche
🐷|pig face, animal|cara de cerdo, chancho
🐖|pig, farm|cerdo, puerco granja
🐗|boar, wild pig|jabalí, cerdo salvaje
🐽|pig nose, snout|nariz de cerdo, hocico
🐏|ram, sheep|carnero, oveja
🐑|ewe, sheep wool|oveja, lana
🐐|goat, greatest|cabra, chivo
🐪|camel, desert|dromedario, desierto
🐫|two hump camel, desert|camello, jorobas
🦙|llama, alpaca andes|llama, alpaca andes
🦒|giraffe, tall|jirafa, cuello
🐘|elephant, animal|elefante, trompa
🦣|mammoth, extinct|mamut, extinto
🦏|rhinoceros, rhino|rinoceronte, cuerno
🦛|hippopotamus, hippo|hipopótamo, río
🐭|mouse face, animal|cara de ratón, animal
🐁|mouse, rodent|ratón, roedor
🐀|rat, rodent|rata, roedor
🐹|hamster, pet|hámster, mascota
🐰|rabbit face, bunny|cara de conejo, conejito
🐇|rabbit, bunny|conejo, liebre
🐿️|chipmunk, squirrel|ardilla, roedor
🦫|beaver, dam|castor, presa
🦔|hedgehog, spiny|erizo, púas
🦇|bat, night|murciélago, noche
🐻|bear, animal|oso, animal
🐻‍❄️|polar bear, arctic|oso polar, ártico
🐨|koala, australia|koala, australia
🐼|panda, bear china|panda, oso china
🦥|sloth, slow lazy|perezoso, lento
🦦|otter, river|nutria, río
🦨|skunk, smell|zorrillo, mofeta olor
🦘|kangaroo, australia|canguro, australia
🦡|badger, animal|tejón, animal
🐾|paw prints, pet tracks|huellas de animal, patitas
🦃|turkey, thanksgiving|pavo, cena
🐔|chicken, hen|gallina, pollo
🐓|rooster, cock|gallo, amanecer
🐣|hatching chick, egg birth|pollito saliendo del huevo, nacimiento
🐤|baby chick, yellow|pollito, amarillo
🐥|front facing chick, bird|pollito de frente, ave
🐦|bird, tweet|pájaro, ave
🐧|penguin, linux ice|pingüino, linux hielo
🕊️|dove, peace|paloma, paz
🦅|eagle, bird|águila, ave
🦆|duck, bird|pato, ave
🦢|swan, elegant|cisne, elegante
🦉|owl, wise night|búho, lechuza sabio
🦤|dodo, extinct|dodo, extinto
🪶|feather, light|pluma, liviano
🦩|flamingo, pink|flamenco, rosado
🦚|peacock, proud|pavo real, plumaje
🦜|parrot, talk|loro, perico
🪽|wing, fly angel|ala, volar ángel
🐦‍⬛|black bird, crow raven|pájaro negro, cuervo
🪿|goose, bird|ganso, ave
🐸|frog, toad|rana, sapo
🐊|crocodile, alligator|cocodrilo, caimán
🐢|turtle, slow|tortuga, lenta
🦎|lizard, reptile|lagartija, reptil
🐍|snake, python|serpiente, víbora culebra
🐲|dragon face, myth|cara de dragón, mito
🐉|dragon, myth|dragón, fantasía
🦕|sauropod, dinosaur|saurópodo, dinosaurio
🦖|t rex, dinosaur|tiranosaurio, dinosaurio
🐳|spouting whale, sea|ballena lanzando agua, mar
🐋|whale, ocean|ballena, océano
🐬|dolphin, sea|delfín, mar
🦭|seal, sea lion|foca, lobo marino
🐟|fish, sea|pez, pescado
🐠|tropical fish, reef|pez tropical, arrecife
🐡|blowfish, puffer|pez globo, inflado
🦈|shark, danger|tiburón, peligro
🐙|octopus, sea|pulpo, tentáculos
🐚|spiral shell, beach|caracola, playa concha
🪸|coral, reef|coral, arrecife
🪼|jellyfish, sea|medusa, mar
🐌|snail, slow|caracol, lento
🦋|butterfly, pretty|mariposa, bonita
🐛|bug, caterpillar error|oruga, gusano error
🐜|ant, insect|hormiga, insecto
🐝|honeybee, bee|abeja, miel
🪲|beetle, insect|escarabajo, insecto
🐞|lady beetle, ladybug|mariquita, catarina
🦗|cricket, grasshopper|grillo, saltamontes
🪳|cockroach, pest|cucaracha, plaga
🕷️|spider, insect|araña, insecto
🕸️|spider web, net|telaraña, red
🦂|scorpion, sting|escorpión, alacrán
🦟|mosquito, bite|mosquito, zancudo
🪰|fly, pest|mosca, insecto
🪱|worm, earth|lombriz, gusano
🦠|microbe, virus germ|microbio, virus germen
💐|bouquet, flowers gift|ramo de flores, regalo
🌸|cherry blossom, flower spring|flor de cerezo, primavera
💮|white flower, stamp|flor blanca, sello
🪷|lotus, flower|flor de loto, pureza
🏵️|rosette, flower award|escarapela floral, premio
🌹|rose, love flower|rosa, amor flor
🥀|wilted flower, sad|flor marchita, triste
🌺|hibiscus, flower|hibisco, flor
🌻|sunflower, sun flower|girasol, flor sol
🌼|blossom, daisy|margarita, flor
🌷|tulip, flower|tulipán, flor
🪻|hyacinth, lavender flower|jacinto, lavanda flor
🌱|seedling, plant grow|brote, planta crecer
🪴|potted plant, house|planta en maceta, hogar
🌲|evergreen tree, pine|pino, árbol perenne
🌳|deciduous tree, forest|árbol frondoso, bosque
🌴|palm tree, beach|palmera, playa
🌵|cactus, desert|cactus, desierto
🌾|sheaf of rice, wheat|espiga, arroz trigo
🌿|herb, leaf|hierba, hoja
☘️|shamrock, clover|trébol, irlanda
🍀|four leaf clover, luck|trébol de cuatro hojas, suerte
🍁|maple leaf, autumn|hoja de arce, otoño
🍂|fallen leaf, autumn|hojas caídas, otoño
🍃|leaf fluttering, wind|hojas al viento, brisa
🪹|empty nest, home|nido vacío, hogar
🪺|nest with eggs, home|nido con huevos, crías
🍄|mushroom, fungus|hongo, seta champiñón
🍇|grapes, fruit wine|uvas, fruta vino
🍈|melon, fruit|melón, fruta
🍉|watermelon, fruit summer|sandía, fruta verano
🍊|tangerine, orange|mandarina, naranja
🍋|lemon, sour|limón, ácido
🍋‍🟩|lime, citrus|lima, cítrico
🍌|banana, fruit|plátano, banana
🍍|pineapple, fruit|piña, ananá
🥭|mango, fruit|mango, fruta
🍎|red apple, fruit|manzana roja, fruta
🍏|green apple, fruit|manzana verde, fruta
🍐|pear, fruit|pera, fruta
🍑|peach, fruit|durazno, melocotón
🍒|cherries, fruit|cerezas, guindas
🍓|strawberry, fruit|fresa, frutilla
🫐|blueberries, fruit|arándanos, fruta
🥝|kiwi fruit, fruit|kiwi, fruta
🍅|tomato, vegetable|tomate, verdura
🫒|olive, oil|aceituna, oliva
🥥|coconut, palm|coco, palma
🥑|avocado, guacamole|aguacate, palta
🍆|eggplant, aubergine|berenjena, verdura
🥔|potato, vegetable|papa, patata
🥕|carrot, vegetable|zanahoria, verdura
🌽|ear of corn, maize|maíz, choclo elote
🌶️|hot pepper, spicy chili|ají picante, chile
🫑|bell pepper, capsicum|pimiento, pimentón morrón
🥒|cucumber, pickle|pepino, verdura
🥬|leafy green, lettuce|verdura de hoja, lechuga acelga
🥦|broccoli, vegetable|brócoli, verdura
🧄|garlic, flavor|ajo, sabor
🧅|onion, flavor|cebolla, sabor
🥜|peanuts, nuts|maní, cacahuate
🫘|beans, legume|frijoles, porotos
🌰|chestnut, nut|castaña, fruto seco
🫚|ginger root, spice|jengibre, especia
🫛|pea pod, peas|vaina de arvejas, guisantes
🍞|bread, loaf|pan, hogaza
🥐|croissant, bakery|cruasán, medialuna
🥖|baguette, bread french|baguete, pan francés
🫓|flatbread, pita|pan plano, pita arepa
🥨|pretzel, snack|pretzel, lazo salado
🥯|bagel, bread|rosquilla de pan, bagel
🥞|pancakes, breakfast|panqueques, tortitas desayuno
🧇|waffle, breakfast|gofre, wafle
🧀|cheese wedge, dairy|queso, lácteo
🍖|meat on bone, food|carne con hueso, comida
🍗|poultry leg, chicken|muslo de pollo, presa
🥩|cut of meat, steak|corte de carne, bistec
🥓|bacon, breakfast|tocino, panceta
🍔|hamburger, burger|hamburguesa, comida rápida
🍟|french fries, chips|papas fritas, patatas
🍕|pizza, slice|pizza, porción
🌭|hot dog, sausage|perro caliente, pancho salchicha
🥪|sandwich, lunch|sándwich, emparedado
🌮|taco, mexican|taco, mexicano
🌯|burrito, wrap|burrito, enrollado
🫔|tamale, corn|tamal, humita
🥙|stuffed flatbread, kebab|pan relleno, kebab
🧆|falafel, chickpea|falafel, garbanzo
🥚|egg, breakfast|huevo, desayuno
🍳|cooking, fried egg pan|cocinando, huevo frito sartén
🥘|shallow pan of food, paella|paellera, guiso
🍲|pot of food, stew soup|olla de comida, estofado sopa
🫕|fondue, cheese|fondue, queso fundido
🥣|bowl with spoon, cereal|tazón con cuchara, cereal
🥗|green salad, healthy|ensalada, saludable
🍿|popcorn, movie|palomitas, pipocas cine
🧈|butter, dairy|mantequilla, manteca
🧂|salt, seasoning|sal, condimento
🥫|canned food, tin|comida enlatada, lata
🍱|bento box, japanese|bento, caja japonesa
🍘|rice cracker, snack|galleta de arroz, bocadillo
🍙|rice ball, onigiri|bola de arroz, onigiri
🍚|cooked rice, bowl|arroz cocido, plato
🍛|curry rice, spicy|arroz con curry, picante
🍜|steaming bowl, ramen noodles|ramen, fideos sopa
🍝|spaghetti, pasta|espaguetis, pasta tallarines
🍠|roasted sweet potato, yam|camote asado, batata
🍢|oden, skewer|brocheta japonesa, oden
🍣|sushi, japanese|sushi, japonés
🍤|fried shrimp, tempura|camarón frito, tempura
🍥|fish cake, narutomaki|pastel de pescado, naruto
🥮|moon cake, festival|pastel de luna, festival
🍡|dango, sweet skewer|dango, brocheta dulce
🥟|dumpling, empanada|empanadilla, empanada
🥠|fortune cookie, luck|galleta de la fortuna, suerte
🥡|takeout box, delivery|comida para llevar, reparto
🦀|crab, rust seafood|cangrejo, marisco
🦞|lobster, seafood|langosta, marisco
🦐|shrimp, seafood|camarón, gamba
🦑|squid, seafood|calamar, marisco
🦪|oyster, pearl|ostra, perla
🍦|soft ice cream, dessert|helado suave, postre
🍧|shaved ice, dessert|granizado, raspadilla
🍨|ice cream, dessert|helado, copa
🍩|doughnut, donut sweet|dona, rosquilla dulce
🍪|cookie, biscuit|galleta, dulce
🎂|birthday cake, party|pastel de cumpleaños, torta fiesta
🍰|shortcake, slice dessert|porción de pastel, torta
🧁|cupcake, sweet|magdalena, quequito
🥧|pie, dessert|tarta, pay
🍫|chocolate bar, sweet|chocolate, tableta
🍬|candy, sweet|caramelo, dulce
🍭|lollipop, sweet|piruleta, chupetín
🍮|custard, flan|flan, natillas
🍯|honey pot, sweet|tarro de miel, dulce
🍼|baby bottle, milk|biberón, mamadera
🥛|glass of milk, drink|vaso de leche, bebida
☕|hot beverage, coffee tea|café, té bebida caliente
🫖|teapot, tea|tetera, té
🍵|teacup without handle, green tea|taza de té, té verde
🍶|sake, bottle|sake, botella
🍾|bottle with popping cork, champagne celebrate|champán, descorchar celebrar
🍷|wine glass, drink|copa de vino, bebida
🍸|cocktail glass, martini|cóctel, martini
🍹|tropical drink, juice|bebida tropical, trago
🍺|beer mug, drink|jarra de cerveza, chela
🍻|clinking beer mugs, cheers|brindis con cerveza, salud
🥂|clinking glasses, toast cheers|brindis con copas, celebrar
🥃|tumbler glass, whisky|vaso de whisky, trago
🫗|pouring liquid, spill|verter líquido, derramar
🥤|cup with straw, soda|vaso con pajita, refresco
🧋|bubble tea, boba|té de burbujas, boba
🧃|beverage box, juice|jugo en caja, zumo
🧉|mate, drink argentina|mate, yerba bombilla
🧊|ice, cube cold|hielo, cubito frío
🥢|chopsticks, eat|palillos, comer
🍽️|fork and knife with plate, dinner|plato con cubiertos, cena comida
🍴|fork and knife, cutlery|tenedor y cuchillo, cubiertos
🥄|spoon, cutlery|cuchara, cubierto
🔪|kitchen knife, chef|cuchillo de cocina, cortar
🫙|jar, container|frasco, tarro
🏺|amphora, vase|ánfora, vasija
🌍|globe europe africa, earth world|globo europa y áfrica, mundo tierra
🌎|globe americas, earth world|globo américa, mundo tierra
🌏|globe asia australia, earth|globo asia y oceanía, mundo
🌐|globe with meridians, internet web|globo con meridianos, internet red
🗺️|world map, travel|mapa del mundo, viaje
🗾|map of japan, country|mapa de japón, país
🧭|compass, direction|brújula, orientación
🏔️|snow capped mountain, peak|montaña nevada, cumbre
⛰️|mountain, hike|montaña, cerro
🌋|volcano, eruption|volcán, erupción
🗻|mount fuji, japan|monte fuji, japón
🏕️|camping, tent|campamento, acampar
🏖️|beach with umbrella, vacation|playa con sombrilla, vacaciones
🏜️|desert, sand|desierto, arena
🏝️|desert island, tropical|isla desierta, tropical
🏞️|national park, nature|parque nacional, naturaleza
🏟️|stadium, arena|estadio, cancha
🏛️|classical building, museum|edificio clásico, museo
🏗️|building construction, crane|obra en construcción, grúa
🧱|brick, wall|ladrillo, pared
🪨|rock, stone|roca, piedra
🪵|wood, log|madera, leño
🛖|hut, cabin|choza, cabaña
🏘️|houses, neighborhood|casas, barrio
🏚️|derelict house, abandoned|casa abandonada, ruina
🏠|house, home|casa, hogar inicio
🏡|house with garden, home|casa con jardín, hogar
🏢|office building, work|edificio de oficinas, trabajo
🏣|japanese post office, mail|correo japonés, postal
🏤|post office, mail|oficina de correos, correo
🏥|hospital, health|hospital, salud
🏦|bank, money|banco, dinero
🏨|hotel, travel|hotel, alojamiento
🏩|love hotel, romance|motel, romance
🏪|convenience store, shop|tienda de barrio, kiosco
🏫|school, study|escuela, colegio
🏬|department store, mall|grandes almacenes, centro comercial
🏭|factory, industry|fábrica, industria
🏯|japanese castle, fort|castillo japonés, fortaleza
🏰|castle, palace|castillo, palacio
💒|wedding, chapel|boda, capilla
🗼|tokyo tower, landmark|torre de tokio, monumento
🗽|statue of liberty, new york|estatua de la libertad, nueva york
⛪|church, religion|iglesia, religión
🕌|mosque, islam|mezquita, islam
🛕|hindu temple, religion|templo hindú, religión
🕍|synagogue, jewish|sinagoga, judaísmo
⛩️|shinto shrine, japan|santuario sintoísta, japón
🕋|kaaba, mecca|kaaba, meca
⛲|fountain, park|fuente, parque
⛺|tent, camping|carpa, tienda de campaña
🌁|foggy, mist city|neblina, ciudad con niebla
🌃|night with stars, city|noche estrellada, ciudad
🏙️|cityscape, skyline|paisaje urbano, ciudad
🌄|sunrise over mountains, morning|amanecer en la montaña, mañana
🌅|sunrise, dawn|amanecer, alba
🌆|cityscape at dusk, evening|ciudad al atardecer, tarde
🌇|sunset, dusk|puesta de sol, atardecer ocaso
🌉|bridge at night, city|puente de noche, ciudad
♨️|hot springs, steam|aguas termales, vapor
🎠|carousel horse, fair|carrusel, calesita
🛝|playground slide, park|tobogán, parque
🎡|ferris wheel, fair|noria, rueda de la fortuna
🎢|roller coaster, park|montaña rusa, parque de diversiones
💈|barber pole, haircut|poste de barbería, peluquero
🎪|circus tent, show|carpa de circo, espectáculo
🚂|locomotive, steam train|locomotora, tren de vapor
🚃|railway car, train|vagón, tren
🚄|high speed train, rail|tren de alta velocidad, ferrocarril
🚅|bullet train, japan|tren bala, japón
🚆|train, rail|tren, ferroviario
🚇|metro, subway|metro, subterráneo
🚈|light rail, train|tren ligero, riel
🚉|station, train stop|estación, andén
🚊|tram, streetcar|tranvía, transporte
🚝|monorail, transport|monorriel, transporte
🚞|mountain railway, train|tren de montaña, vía
🚋|tram car, trolley|vagón de tranvía, trolebús
🚌|bus, transport|autobús, micro colectivo
🚍|oncoming bus, transport|autobús de frente, micro
🚎|trolleybus, transport|trolebús, eléctrico
🚐|minibus, van|minibús, furgoneta
🚑|ambulance, emergency|ambulancia, emergencia
🚒|fire engine, truck|camión de bomberos, emergencia
🚓|police car, cop|patrulla, auto policial
🚔|oncoming police car, cop|patrulla de frente, policía
🚕|taxi, cab|taxi, transporte
🚖|oncoming taxi, cab|taxi de frente, pasaje
🚗|automobile, car|automóvil, auto coche carro
🚘|oncoming automobile, car|auto de frente, coche
🚙|sport utility vehicle, suv|todoterreno, vagoneta
🛻|pickup truck, vehicle|camioneta, pickup
🚚|delivery truck, shipping|camión de reparto, envío
🚛|articulated lorry, truck|camión con remolque, tráiler
🚜|tractor, farm|tractor, granja
🏎️|racing car, formula|auto de carreras, fórmula
🏍️|motorcycle, bike|motocicleta, moto
🛵|motor scooter, vespa|motoneta, escúter
🦽|manual wheelchair, access|silla de ruedas, accesibilidad
🦼|motorized wheelchair, access|silla de ruedas eléctrica, movilidad
🛺|auto rickshaw, tuk tuk|mototaxi, tuk tuk
🚲|bicycle, bike|bicicleta, bici
🛴|kick scooter, ride|patinete, monopatín
🛹|skateboard, skate|patineta, skate
🛼|roller skate, skating|patín, patinaje
🚏|bus stop, sign|parada de autobús, paradero
🛣️|motorway, highway road|autopista, carretera
🛤️|railway track, rails|vía del tren, rieles
🛢️|oil drum, barrel|barril de petróleo, tambor
⛽|fuel pump, gas station|surtidor, gasolinera nafta
🛞|wheel, tire|rueda, llanta neumático
🚨|police car light, alert siren|sirena, alerta alarma
🚥|horizontal traffic light, signal|semáforo horizontal, tráfico
🚦|vertical traffic light, signal|semáforo, tráfico
🛑|stop sign, halt|señal de alto, pare
🚧|construction barrier, warning work|valla de obra, en construcción
⚓|anchor, ship|ancla, barco
🛟|ring buoy, rescue help|salvavidas, rescate ayuda
⛵|sailboat, sea|velero, mar
🛶|canoe, boat|canoa, piragua
🚤|speedboat, boat|lancha, bote rápido
🛳️|passenger ship, cruise|crucero, barco de pasajeros
⛴️|ferry, boat|transbordador, ferri
🛥️|motor boat, yacht|bote a motor, yate
🚢|ship, boat|barco, buque
✈️|airplane, flight travel|avión, vuelo viaje
🛩️|small airplane, flight|avioneta, vuelo
🛫|airplane departure, takeoff|despegue, salida
🛬|airplane arrival, landing|aterrizaje, llegada
🪂|parachute, skydive|paracaídas, salto
💺|seat, chair flight|asiento, butaca
🚁|helicopter, fly|helicóptero, vuelo
🚟|suspension railway, train|tren colgante, transporte
🚠|mountain cableway, cable car|teleférico de montaña, cabina
🚡|aerial tramway, cable car|teleférico, funicular
🛰️|satellite, space|satélite, espacio
🚀|rocket, launch space deploy|cohete, lanzamiento espacio
🛸|flying saucer, ufo|platillo volador, ovni
🛎️|bellhop bell, hotel service|timbre de recepción, servicio
🧳|luggage, travel suitcase|equipaje, maleta viaje
⌛|hourglass done, time|reloj de arena, tiempo
⏳|hourglass flowing, loading wait|reloj de arena corriendo, esperando carga
⌚|watch, time|reloj de pulsera, hora
⏰|alarm clock, wake|reloj despertador, alarma
⏱️|stopwatch, timer|cronómetro, tiempo
⏲️|timer clock, countdown|temporizador, cuenta atrás
🕰️|mantelpiece clock, time|reloj de mesa, antiguo
🕛|twelve o clock, noon midnight|las doce, mediodía medianoche
🕧|twelve thirty, time|doce y media, hora
🕐|one o clock, time|la una, hora
🕑|two o clock, time|las dos, hora
🕒|three o clock, time|las tres, hora
🕓|four o clock, time|las cuatro, hora
🕔|five o clock, time|las cinco, hora
🕕|six o clock, time|las seis, hora
🕖|seven o clock, time|las siete, hora
🕗|eight o clock, time|las ocho, hora
🕘|nine o clock, time|las nueve, hora
🕙|ten o clock, time|las diez, hora
🕚|eleven o clock, time|las once, hora
🌑|new moon, night|luna nueva, noche
🌒|waxing crescent moon, phase|luna creciente, fase
🌓|first quarter moon, phase|cuarto creciente, luna
🌔|waxing gibbous moon, phase|gibosa creciente, luna
🌕|full moon, night|luna llena, noche
🌖|waning gibbous moon, phase|gibosa menguante, luna
🌗|last quarter moon, phase|cuarto menguante, luna
🌘|waning crescent moon, phase|luna menguante, fase
🌙|crescent moon, night sleep|media luna, noche dormir
🌚|new moon face, dark|luna nueva con cara, oscura
🌛|first quarter moon face, night|luna creciente con cara, noche
🌜|last quarter moon face, night|luna menguante con cara, noche
🌡️|thermometer, temperature|termómetro, temperatura
☀️|sun, sunny weather|sol, soleado clima
🌝|full moon face, smile|luna llena con cara, sonrisa
🌞|sun with face, summer|sol con cara, verano
🪐|ringed planet, saturn|planeta con anillos, saturno
⭐|star, favorite|estrella, favorito
🌟|glowing star, shine|estrella brillante, resplandor
🌠|shooting star, wish|estrella fugaz, deseo
🌌|milky way, galaxy|vía láctea, galaxia
☁️|cloud, weather|nube, nublado
⛅|sun behind cloud, partly cloudy|sol entre nubes, parcialmente nublado
⛈️|cloud with lightning and rain, storm|tormenta eléctrica, lluvia rayo
🌤️|sun behind small cloud, fair|sol con nube pequeña, despejado
🌥️|sun behind large cloud, overcast|sol tras nube grande, cubierto
🌦️|sun behind rain cloud, shower|sol con lluvia, chubasco
🌧️|cloud with rain, rainy|nube con lluvia, lluvioso
🌨️|cloud with snow, snowy|nube con nieve, nevada
🌩️|cloud with lightning, thunder|nube con rayo, trueno
🌪️|tornado, twister|tornado, remolino
🌫️|fog, haze|niebla, bruma
🌬️|wind face, blow|viento, soplar
🌀|cyclone, spiral hurricane|ciclón, espiral huracán
🌈|rainbow, colors|arcoíris, colores
🌂|closed umbrella, rain|paraguas cerrado, lluvia
☂️|umbrella, rain|paraguas, sombrilla
☔|umbrella with rain drops, weather|paraguas con lluvia, mojado
⛱️|umbrella on ground, beach|sombrilla, playa
⚡|high voltage, lightning fast energy|alto voltaje, rayo energía rápido
❄️|snowflake, cold winter|copo de nieve, frío invierno
☃️|snowman with snow, winter|muñeco de nieve nevando, invierno
⛄|snowman, winter|muñeco de nieve, frío
☄️|comet, space|cometa, espacio
🔥|fire, flame hot lit|fuego, llama candela
💧|droplet, water|gota, agua
🌊|water wave, ocean sea|ola, mar océano
🎃|jack o lantern, halloween pumpkin|calabaza de halloween, noche de brujas
🎄|christmas tree, holiday|árbol de navidad, fiesta
🎆|fireworks, celebrate|fuegos artificiales, celebración
🎇|sparkler, firework|bengala, chispas
🧨|firecracker, explosive|petardo, cohetillo
✨|sparkles, shine magic new|destellos, brillo magia nuevo
🎈|balloon, party|globo, fiesta
🎉|party popper, celebrate tada|cotillón, celebrar felicidades
🎊|confetti ball, party|bola de confeti, fiesta
🎋|tanabata tree, wish|árbol de los deseos, tanabata
🎍|pine decoration, new year|adorno de pino, año nuevo
🎎|japanese dolls, festival|muñecas japonesas, festival
🎏|carp streamer, wind|banderín de carpas, viento
🎐|wind chime, sound|campanilla de viento, móvil
🎑|moon viewing ceremony, festival|contemplación de la luna, festival
🧧|red envelope, money gift|sobre rojo, dinero regalo
🎀|ribbon, bow|lazo, moño
🎁|wrapped gift, present|regalo, obsequio
🎗️|reminder ribbon, cause|lazo conmemorativo, causa
🎟️|admission tickets, event|entradas, boletos
🎫|ticket, pass support|ticket, boleto pase
🎖️|military medal, honor|medalla militar, honor
🏆|trophy, winner champion|trofeo, ganador campeón
🏅|sports medal, award|medalla deportiva, premio
🥇|first place medal, gold|medalla de oro, primer lugar
🥈|second place medal, silver|medalla de plata, segundo lugar
🥉|third place medal, bronze|medalla de bronce, tercer lugar
⚽|soccer ball, football|balón de fútbol, pelota
⚾|baseball, ball|béisbol, pelota
🥎|softball, ball|sóftbol, pelota
🏀|basketball, hoop|baloncesto, básquet
🏐|volleyball, ball|voleibol, vóley
🏈|american football, ball|fútbol americano, ovoide
🏉|rugby football, ball|rugby, ovalado
🎾|tennis, racket|tenis, raqueta
🥏|flying disc, frisbee|disco volador, frisbi
🎳|bowling, pins|bolos, boliche
🏏|cricket game, bat|críquet, bate
🏑|field hockey, stick|hockey sobre césped, palo
🏒|ice hockey, puck|hockey sobre hielo, disco
🥍|lacrosse, stick|lacrosse, raqueta de red
🏓|ping pong, table tennis|tenis de mesa, pimpón
🏸|badminton, shuttlecock|bádminton, volante
🥊|boxing glove, fight|guante de boxeo, pelea
🥋|martial arts uniform, karate judo|uniforme de artes marciales, karate
🥅|goal net, score|portería, arco gol
⛳|flag in hole, golf|hoyo de golf, bandera
⛸️|ice skate, skating|patín de hielo, patinaje
🎣|fishing pole, fish|caña de pescar, pesca
🤿|diving mask, snorkel|máscara de buceo, esnórquel
🎽|running shirt, sash|camiseta de atletismo, dorsal
🎿|skis, snow|esquís, nieve
🛷|sled, sleigh|trineo, nieve
🥌|curling stone, ice|piedra de curling, hielo
🎯|bullseye, target goal dart|diana, objetivo meta dardo
🪀|yo yo, toy|yoyó, juguete
🪁|kite, fly wind|cometa volantín, barrilete
🔫|water pistol, gun toy|pistola de agua, juguete
🎱|pool 8 ball, billiards|bola ocho, billar
🔮|crystal ball, future magic|bola de cristal, futuro adivinar
🪄|magic wand, wizard|varita mágica, truco
🎮|video game, controller play|videojuego, mando control
🕹️|joystick, arcade|palanca de juego, arcade
🎰|slot machine, casino|tragamonedas, casino
🎲|game die, dice random|dado, azar juego
🧩|puzzle piece, plugin extension|pieza de rompecabezas, extensión complemento
🧸|teddy bear, toy|osito de peluche, juguete
🪅|pinata, party|piñata, fiesta
🪩|mirror ball, disco|bola de espejos, discoteca
🪆|nesting dolls, russian|muñeca rusa, matrioska
♠️|spade suit, cards|picas, naipes
♥️|heart suit, cards|corazones de baraja, naipes
♦️|diamond suit, cards|diamantes de baraja, naipes
♣️|club suit, cards|tréboles de baraja, naipes
♟️|chess pawn, strategy|peón de ajedrez, estrategia
🃏|joker, card wild|comodín, carta
🀄|mahjong red dragon, tile|dragón rojo de mahjong, ficha
🎴|flower playing cards, game|cartas de flores, naipes japoneses
🎭|performing arts, theater masks|artes escénicas, teatro máscaras
🖼️|framed picture, art image|cuadro, imagen arte
🎨|artist palette, paint color design|paleta de pintor, pintura color diseño
🧵|thread, sewing|hilo, costura
🪡|sewing needle, stitch|aguja de coser, puntada
🧶|yarn, knitting|ovillo de lana, tejido
🪢|knot, rope tie|nudo, cuerda
👓|glasses, eyewear|lentes, anteojos gafas
🕶️|sunglasses, cool|gafas de sol, lentes oscuros
🥽|goggles, protection|gafas protectoras, antiparras
🥼|lab coat, scientist|bata de laboratorio, guardapolvo
🦺|safety vest, protection|chaleco de seguridad, reflectante
👔|necktie, shirt work|corbata, camisa trabajo
👕|t shirt, clothes|camiseta, polera ropa
👖|jeans, pants|vaqueros, pantalones
🧣|scarf, winter|bufanda, invierno
🧤|gloves, winter|guantes, abrigo
🧥|coat, jacket|abrigo, chaqueta
🧦|socks, clothes|medias, calcetines
👗|dress, clothes|vestido, ropa
👘|kimono, japan|kimono, japón
🥻|sari, clothes|sari, india
🩱|one piece swimsuit, pool|traje de baño, enterizo
🩲|briefs, underwear|calzoncillo, ropa interior
🩳|shorts, clothes|pantalón corto, short
👙|bikini, beach|biquini, playa
👚|woman s clothes, blouse|ropa de mujer, blusa
🪭|folding hand fan, cool|abanico, calor
👛|purse, coin|monedero, cartera pequeña
👜|handbag, purse|bolso, cartera
👝|clutch bag, pouch|neceser, bolsa de mano
🛍️|shopping bags, buy|bolsas de compras, comprar
🎒|backpack, school bag|mochila, escolar
🩴|thong sandal, flip flop|chancla, ojota
👞|man s shoe, footwear|zapato de hombre, calzado
👟|running shoe, sneaker|zapatilla, tenis deportivo
🥾|hiking boot, trek|bota de montaña, senderismo
🥿|flat shoe, ballet|zapato plano, balerina
👠|high heeled shoe, fashion|zapato de tacón, moda
👡|woman s sandal, footwear|sandalia, calzado
🩰|ballet shoes, dance|zapatillas de ballet, danza
👢|woman s boot, footwear|bota, calzado
🪮|hair pick, afro comb|peineta, peine
👑|crown, king queen|corona, rey reina
👒|woman s hat, sun|sombrero de mujer, pamela
🎩|top hat, magic formal|sombrero de copa, galera
🎓|graduation cap, university|birrete, graduación
🧢|billed cap, hat|gorra, visera
🪖|military helmet, army|casco militar, ejército
⛑️|rescue worker s helmet, safety|casco de rescate, socorro
📿|prayer beads, rosary|rosario, cuentas
💄|lipstick, makeup|lápiz labial, maquillaje
💍|ring, wedding engagement|anillo, boda compromiso
💎|gem stone, diamond|gema, diamante joya
🔇|muted speaker, silent|altavoz silenciado, mudo
🔈|speaker low volume, sound|altavoz, volumen bajo
🔉|speaker medium volume, sound|volumen medio, sonido
🔊|speaker high volume, loud|volumen alto, parlante
📢|loudspeaker, announce|altoparlante, anuncio
📣|megaphone, cheer|megáfono, animar
📯|postal horn, mail|corneta postal, correo
🔔|bell, notification|campana, notificación aviso
🔕|bell with slash, mute|campana tachada, no molestar
🎼|musical score, sheet|partitura, pentagrama
🎵|musical note, song|nota musical, canción
🎶|musical notes, music melody|notas musicales, música melodía
🎙️|studio microphone, podcast|micrófono de estudio, pódcast
🎚️|level slider, mixer|control deslizante, mezclador
🎛️|control knobs, settings|perillas de control, ajustes
🎤|microphone, sing karaoke|micrófono, cantar
🎧|headphone, audio music|auriculares, audífonos música
📻|radio, broadcast|radio, emisora
🎷|saxophone, jazz|saxofón, jazz
🪗|accordion, music|acordeón, música
🎸|guitar, rock|guitarra, rock
🎹|musical keyboard, piano|teclado musical, piano
🎺|trumpet, brass|trompeta, metales
🎻|violin, orchestra|violín, orquesta
🪕|banjo, folk|banyo, folclore
🥁|drum, beat|tambor, batería
🪘|long drum, conga|tambor alargado, conga
🪇|maracas, rhythm|maracas, ritmo
🪈|flute, music|flauta, quena
📱|mobile phone, smartphone|celular, teléfono móvil
📲|mobile phone with arrow, receive call|celular con flecha, llamada entrante
☎️|telephone, call|teléfono, llamar
📞|telephone receiver, call|auricular de teléfono, llamada
📟|pager, beeper|buscapersonas, bíper
📠|fax machine, office|fax, oficina
🔋|battery, power|batería, pila energía
🪫|low battery, empty|batería baja, agotada
🔌|electric plug, power|enchufe, cargador
💻|laptop, computer|computadora portátil, laptop notebook
🖥️|desktop computer, monitor screen|computadora de escritorio, monitor pantalla
🖨️|printer, print|impresora, imprimir
⌨️|keyboard, type|teclado, escribir
🖱️|computer mouse, click|ratón de computadora, mouse clic
🖲️|trackball, pointer|bola de control, puntero
💽|computer disk, minidisc|minidisco, disco
💾|floppy disk, save|disquete, guardar
💿|optical disk, cd|disco compacto, cd
📀|dvd, disc|dvd, disco
🧮|abacus, calculate|ábaco, cuentas
🎥|movie camera, film|cámara de cine, película
🎞️|film frames, movie|fotogramas, cinta
📽️|film projector, cinema|proyector de cine, película
🎬|clapper board, action|claqueta, acción rodaje
📺|television, tv|televisión, tele
📷|camera, photo|cámara, foto
📸|camera with flash, snapshot screenshot|cámara con flash, captura foto
📹|video camera, record|videocámara, grabar
📼|videocassette, vhs|videocasete, cinta
🔍|magnifying glass left, search zoom|lupa izquierda, buscar
🔎|magnifying glass right, search zoom|lupa derecha, búsqueda
🕯️|candle, light|vela, luz
💡|light bulb, idea|bombilla, idea foco
🔦|flashlight, torch|linterna, luz
🏮|red paper lantern, light|farol rojo, linterna japonesa
🪔|diya lamp, oil|lámpara de aceite, diya
📔|notebook with decorative cover, journal|cuaderno decorado, diario
📕|closed book, read|libro cerrado, lectura
📖|open book, read|libro abierto, leer
📗|green book, study|libro verde, estudio
📘|blue book, study|libro azul, estudio
📙|orange book, study|libro naranja, estudio
📚|books, library|libros, biblioteca
📓|notebook, notes|cuaderno, apuntes
📒|ledger, notes|libro de cuentas, registro
📃|page with curl, document|página doblada, documento
📜|scroll, history|pergamino, historia
📄|page facing up, document file|documento, archivo hoja
📰|newspaper, news|periódico, noticias
🗞️|rolled up newspaper, news|periódico enrollado, prensa
📑|bookmark tabs, sections|pestañas de marcador, secciones
🔖|bookmark, save|marcador, separador
🏷️|label, tag|etiqueta, precio
💰|money bag, rich|bolsa de dinero, plata
🪙|coin, money|moneda, dinero
💴|yen banknote, money|billete de yen, dinero
💵|dollar banknote, money cash|billete de dólar, efectivo
💶|euro banknote, money|billete de euro, dinero
💷|pound banknote, money|billete de libra, dinero
💸|money with wings, spend|dinero volando, gasto
💳|credit card, pay|tarjeta de crédito, pagar
🧾|receipt, invoice|recibo, factura
💹|chart increasing with yen, market|mercado al alza, bolsa
✉️|envelope, mail email|sobre, correo carta
📧|e mail, email|correo electrónico, mail
📨|incoming envelope, receive|correo entrante, recibido
📩|envelope with arrow, send|sobre con flecha, enviar
📤|outbox tray, sent|bandeja de salida, enviados
📥|inbox tray, download received|bandeja de entrada, descarga
📦|package, box|paquete, caja
📫|closed mailbox with raised flag, mail|buzón con correo, cartas
📪|closed mailbox with lowered flag, empty|buzón cerrado, sin correo
📬|open mailbox with raised flag, new mail|buzón abierto con correo, nuevo
📭|open mailbox with lowered flag, empty|buzón abierto vacío, correo
📮|postbox, mail|buzón de correos, postal
🗳️|ballot box, vote|urna, voto elección
✏️|pencil, edit write|lápiz, editar escribir
✒️|black nib, pen|punta de pluma, firma
🖋️|fountain pen, write|pluma fuente, escribir
🖊️|pen, write|bolígrafo, lapicero
🖌️|paintbrush, art|pincel, arte
🖍️|crayon, color|crayón, color
📝|memo, note write|nota, apunte anotar
💼|briefcase, work business|maletín, trabajo negocios
📁|file folder, directory|carpeta, directorio
📂|open file folder, directory|carpeta abierta, archivos
🗂️|card index dividers, organize|separadores de archivo, organizar
📅|calendar, date|calendario, fecha
📆|tear off calendar, date|calendario de hojas, día
🗒️|spiral notepad, notes|bloc de notas, libreta
🗓️|spiral calendar, schedule|calendario de espiral, agenda
📇|card index, contacts|fichero, contactos
📈|chart increasing, graph growth|gráfico al alza, crecimiento
📉|chart decreasing, graph loss|gráfico a la baja, caída
📊|bar chart, stats|gráfico de barras, estadísticas
📋|clipboard, paste copy|portapapeles, pegar copiar
📌|pushpin, pin|chincheta, fijar
📍|round pushpin, location|ubicación, pin de mapa
📎|paperclip, attach|clip, adjuntar
🖇️|linked paperclips, attach|clips unidos, enlazar
📏|straight ruler, measure|regla, medir
📐|triangular ruler, measure|escuadra, medida
✂️|scissors, cut|tijeras, cortar
🗃️|card file box, archive|caja de fichas, archivo
🗄️|file cabinet, storage|archivero, almacenamiento
🗑️|wastebasket, delete trash|papelera, borrar basura
🔒|locked, secure private|candado cerrado, seguro privado
🔓|unlocked, open|candado abierto, desbloqueado
🔏|locked with pen, signature|candado con pluma, firma
🔐|locked with key, secure|candado con llave, cifrado
🔑|key, password|llave, contraseña clave
🗝️|old key, vintage|llave antigua, secreto
🔨|hammer, tool build|martillo, herramienta compilar
🪓|axe, chop|hacha, cortar
⛏️|pick, mining|pico, minería
⚒️|hammer and pick, tools|martillo y pico, herramientas
🛠️|hammer and wrench, tools settings|martillo y llave, herramientas ajustes
🗡️|dagger, knife|daga, puñal
⚔️|crossed swords, battle|espadas cruzadas, batalla
💣|bomb, explosive|bomba, explosivo
🪃|boomerang, return|bumerán, regreso
🏹|bow and arrow, archery|arco y flecha, tiro
🛡️|shield, security protect|escudo, seguridad protección
🪚|carpentry saw, cut wood|sierra, carpintería
🔧|wrench, fix tool|llave inglesa, arreglar
🪛|screwdriver, tool|destornillador, desarmador
🔩|nut and bolt, hardware|tuerca y tornillo, ferretería
⚙️|gear, settings config|engranaje, ajustes configuración
🗜️|clamp, compress zip|prensa, comprimir
⚖️|balance scale, justice law|balanza, justicia ley
🦯|white cane, blind|bastón blanco, ceguera
🔗|link, url chain|enlace, vínculo url
⛓️‍💥|broken chain, freedom|cadena rota, libertad
⛓️|chains, link|cadenas, eslabones
🪝|hook, catch|gancho, anzuelo
🧰|toolbox, tools|caja de herramientas, taller
🧲|magnet, attract|imán, atracción
🪜|ladder, climb|escalera de mano, subir
⚗️|alembic, chemistry|alambique, química
🧪|test tube, experiment lab|tubo de ensayo, experimento prueba
🧫|petri dish, culture|placa de petri, cultivo
🧬|dna, genetics|adn, genética
🔬|microscope, science|microscopio, ciencia
🔭|telescope, astronomy|telescopio, astronomía
📡|satellite antenna, signal|antena parabólica, señal
💉|syringe, vaccine|jeringa, vacuna
🩸|drop of blood, donate|gota de sangre, donar
💊|pill, medicine|píldora, medicina pastilla
🩹|adhesive bandage, fix patch|curita, parche arreglo
🩼|crutch, injury|muleta, lesión
🩺|stethoscope, doctor|estetoscopio, médico
🩻|x ray, skeleton|radiografía, rayos x
🚪|door, exit|puerta, salida
🛗|elevator, lift|ascensor, elevador
🪞|mirror, reflection|espejo, reflejo
🪟|window, glass|ventana, vidrio
🛏️|bed, sleep|cama, dormir
🛋️|couch and lamp, sofa|sofá y lámpara, sala
🪑|chair, sit|silla, sentarse
🚽|toilet, bathroom|inodoro, baño
🪠|plunger, toilet|desatascador, sopapa
🚿|shower, bath|ducha, baño
🛁|bathtub, bath|bañera, tina
🪤|mouse trap, bait|trampa para ratones, ratonera
🪒|razor, shave|navaja de afeitar, rasurar
🧴|lotion bottle, cream|frasco de loción, crema
🧷|safety pin, attach|imperdible, gancho de ropa
🧹|broom, clean sweep|escoba, limpiar barrer
🧺|basket, laundry|canasta, cesta ropa
🧻|roll of paper, toilet paper|rollo de papel, papel higiénico
🪣|bucket, pail|balde, cubeta
🧼|soap, wash|jabón, lavar
🫧|bubbles, clean soap|burbujas, limpieza
🪥|toothbrush, teeth|cepillo de dientes, higiene
🧽|sponge, clean|esponja, limpieza
🧯|fire extinguisher, safety|extintor, matafuego
🛒|shopping cart, buy|carrito de compras, comprar
🚬|cigarette, smoking|cigarrillo, fumar
⚰️|coffin, funeral|ataúd, funeral
🪦|headstone, grave rip|lápida, tumba
⚱️|funeral urn, ashes|urna funeraria, cenizas
🧿|nazar amulet, evil eye|amuleto nazar, mal de ojo
🪬|hamsa, protection amulet|mano de fátima, amuleto
🗿|moai, stone face|moái, estatua de piedra
🪧|placard, protest sign|pancarta, cartel
🪪|identification card, id license|carnet de identidad, licencia
🏧|atm sign, cash|cajero automático, efectivo
🚮|litter in bin, trash|tirar basura, papelero
🚰|potable water, drink|agua potable, grifo
♿|wheelchair symbol, access|símbolo de silla de ruedas, accesibilidad
🚹|men s room, toilet|baño de hombres, caballeros
🚺|women s room, toilet|baño de mujeres, damas
🚻|restroom, toilet wc|baños, servicios
🚼|baby symbol, changing|símbolo de bebé, cambiador
🚾|water closet, wc|aseo, retrete
🛂|passport control, border|control de pasaportes, migración
🛃|customs, border|aduana, frontera
🛄|baggage claim, airport|recogida de equipaje, aeropuerto
🛅|left luggage, locker|consigna, depósito de equipaje
⚠️|warning, alert caution|advertencia, cuidado aviso
🚸|children crossing, school|cruce de niños, escolar
⛔|no entry, forbidden|prohibido el paso, vedado
🚫|prohibited, ban no|prohibido, no permitido
🚳|no bicycles, forbidden|prohibido bicicletas, sin bicis
🚭|no smoking, forbidden|prohibido fumar, sin humo
🚯|no littering, forbidden|no tirar basura, limpieza
🚱|non potable water, forbidden|agua no potable, no beber
🚷|no pedestrians, forbidden|prohibido peatones, no pasar
📵|no mobile phones, forbidden|prohibido el celular, sin teléfono
🔞|no one under eighteen, adult|prohibido menores, adultos
☢️|radioactive, nuclear danger|radiactivo, peligro nuclear
☣️|biohazard, danger|riesgo biológico, peligro
⬆️|up arrow, north|flecha arriba, norte
↗️|up right arrow, northeast|flecha arriba derecha, noreste
➡️|right arrow emoji, east next|flecha a la derecha, este siguiente
↘️|down right arrow, southeast|flecha abajo derecha, sureste
⬇️|down arrow, south|flecha abajo, sur
↙️|down left arrow, southwest|flecha abajo izquierda, suroeste
⬅️|left arrow, west back|flecha a la izquierda, oeste atrás
↖️|up left arrow, northwest|flecha arriba izquierda, noroeste
↕️|up down arrow, vertical|flecha arriba abajo, vertical
↔️|left right arrow, horizontal|flecha izquierda derecha, horizontal
↩️|right arrow curving left, reply undo|flecha de regreso, responder deshacer
↪️|left arrow curving right, forward redo|flecha hacia adelante, reenviar rehacer
⤴️|right arrow curving up, share|flecha curva arriba, subir
⤵️|right arrow curving down, lower|flecha curva abajo, bajar
🔃|clockwise vertical arrows, reload|flechas en sentido horario, recargar
🔄|counterclockwise arrows button, refresh sync|flechas circulares, actualizar sincronizar
🔙|back arrow, return|flecha volver, atrás
🔚|end arrow, finish|flecha fin, final
🔛|on arrow, active|flecha activado, encendido
🔜|soon arrow, coming|flecha pronto, próximamente
🔝|top arrow, best|flecha cima, lo mejor
🛐|place of worship, pray|lugar de culto, oración
⚛️|atom symbol, science physics|símbolo del átomo, ciencia física
🕉️|om, hindu|om, hinduismo
✡️|star of david, jewish|estrella de david, judaísmo
☸️|wheel of dharma, buddhism|rueda del dharma, budismo
☯️|yin yang, balance|yin yang, equilibrio
✝️|latin cross, christian|cruz latina, cristianismo
☦️|orthodox cross, christian|cruz ortodoxa, religión
☪️|star and crescent, islam|estrella y media luna, islam
☮️|peace symbol, love|símbolo de la paz, armonía
🕎|menorah, jewish|menorá, candelabro
🔯|dotted six pointed star, fortune|estrella de seis puntas, fortuna
🪯|khanda, sikh|khanda, sij
♈|aries, zodiac|aries, zodiaco
♉|taurus, zodiac|tauro, zodiaco
♊|gemini, zodiac|géminis, zodiaco
♋|cancer, zodiac|cáncer, zodiaco
♌|leo, zodiac|leo, zodiaco
♍|virgo, zodiac|virgo, zodiaco
♎|libra, zodiac|libra, zodiaco
♏|scorpio, zodiac|escorpio, zodiaco
♐|sagittarius, zodiac|sagitario, zodiaco
♑|capricorn, zodiac|capricornio, zodiaco
♒|aquarius, zodiac|acuario, zodiaco
♓|pisces, zodiac|piscis, zodiaco
⛎|ophiuchus, zodiac|ofiuco, zodiaco
🔀|shuffle tracks button, random|aleatorio, mezclar
🔁|repeat button, loop|repetir, bucle
🔂|repeat single button, loop one|repetir una, bucle
▶️|play button, start|reproducir, iniciar
⏩|fast forward button, skip|avance rápido, adelantar
⏭️|next track button, skip|pista siguiente, saltar
⏯️|play or pause button, toggle|reproducir o pausar, alternar
◀️|reverse button, back|reproducir al revés, atrás
⏪|fast reverse button, rewind|retroceso rápido, rebobinar
⏮️|last track button, previous|pista anterior, volver
🔼|upwards button, up|botón arriba, subir
⏫|fast up button, top|subida rápida, arriba
🔽|downwards button, down|botón abajo, bajar
⏬|fast down button, bottom|bajada rápida, abajo
⏸️|pause button, hold|pausa, detener
⏹️|stop button, halt|parar, botón de alto
⏺️|record button, capture|grabar, botón de grabación
⏏️|eject button, remove|expulsar, extraer
🎦|cinema, movie|cine, películas
🔅|dim button, low brightness|brillo bajo, atenuar
🔆|bright button, high brightness|brillo alto, iluminar
📶|antenna bars, signal wifi|barras de señal, cobertura
🛜|wireless, wifi network|red inalámbrica, wifi
📳|vibration mode, phone|modo vibración, vibrar
📴|mobile phone off, silent|celular apagado, sin señal
♀️|female sign, woman|signo femenino, mujer
♂️|male sign, man|signo masculino, hombre
⚧️|transgender symbol, identity|símbolo transgénero, identidad
✖️|multiply, times cancel|multiplicar, por equis
➕|plus, add new|más, sumar agregar
➖|minus, subtract remove|menos, restar quitar
➗|divide, division|dividir, división
🟰|heavy equals sign, equal|signo igual, igualdad
♾️|infinity, forever|infinito, siempre
‼️|double exclamation, important|doble exclamación, importante
⁉️|exclamation question, what|exclamación e interrogación, qué
❓|red question mark, help|signo de interrogación, pregunta ayuda
❔|white question mark, doubt|interrogación blanca, duda
❕|white exclamation mark, note|exclamación blanca, nota
❗|red exclamation mark, important|signo de exclamación, importante
〰️|wavy dash, wave|guion ondulado, onda
💱|currency exchange, money|cambio de divisas, moneda
💲|heavy dollar sign, money|signo de dólar, precio
⚕️|medical symbol, health|símbolo médico, salud
♻️|recycling symbol, eco|reciclaje, reciclar
⚜️|fleur de lis, scout|flor de lis, heráldica
🔱|trident emblem, poseidon|tridente, emblema
📛|name badge, id|placa de nombre, distintivo
🔰|japanese symbol for beginner, new|principiante, novato
⭕|hollow red circle, correct|círculo rojo hueco, correcto
✅|check mark button, done ok yes|check verde, hecho listo correcto
☑️|check box with check, task|casilla marcada, tarea check
✔️|heavy check mark, done|marca de verificación, visto check
❌|cross mark, no error wrong|cruz roja, error incorrecto
❎|cross mark button, cancel|botón de cruz, cancelar
➰|curly loop, curl|bucle rizado, lazo
➿|double curly loop, voicemail|bucle doble, buzón de voz
〽️|part alternation mark, japan|marca de alternancia, japonesa
✳️|eight spoked asterisk, star|asterisco de ocho puntas, estrella
✴️|eight pointed star, burst|estrella de ocho puntas, destello
❇️|sparkle, shine|destello verde, brillo
©️|copyright emoji, rights|derechos de autor, propiedad
®️|registered emoji, brand|marca registrada, sello
™️|trade mark emoji, brand|marca comercial, comercio
#️⃣|keycap hash, number sign|tecla numeral, almohadilla
*️⃣|keycap asterisk, star key|tecla asterisco, estrella
0️⃣|keycap zero, number|tecla cero, número
1️⃣|keycap one, number|tecla uno, número
2️⃣|keycap two, number|tecla dos, número
3️⃣|keycap three, number|tecla tres, número
4️⃣|keycap four, number|tecla cuatro, número
5️⃣|keycap five, number|tecla cinco, número
6️⃣|keycap six, number|tecla seis, número
7️⃣|keycap seven, number|tecla siete, número
8️⃣|keycap eight, number|tecla ocho, número
9️⃣|keycap nine, number|tecla nueve, número
🔟|keycap ten, number|tecla diez, número
🔠|input latin uppercase, letters|mayúsculas, letras
🔡|input latin lowercase, letters|minúsculas, letras
🔢|input numbers, digits|números, dígitos
🔣|input symbols, characters|símbolos, caracteres
🔤|input latin letters, alphabet|letras latinas, abecedario
🅰️|a button blood type, letter|grupo sanguíneo a, letra
🆎|ab button blood type, letter|grupo sanguíneo ab, sangre
🅱️|b button blood type, letter|grupo sanguíneo b, letra
🆑|cl button, clear|botón borrar, limpiar
🆒|cool button, nice|botón genial, bacán
🆓|free button, gratis|botón gratis, libre
ℹ️|information, info|información, datos
🆔|id button, identity|botón identificación, identidad
Ⓜ️|circled m, metro|m en círculo, metro
🆕|new button, fresh|botón nuevo, novedad
🆖|ng button, no good|botón no bueno, mal
🅾️|o button blood type, letter|grupo sanguíneo o, letra
🆗|ok button, fine|botón ok, vale
🅿️|p button, parking|estacionamiento, aparcar
🆘|sos button, help emergency|socorro, ayuda emergencia
🆙|up button, level|botón subir de nivel, mejora
🆚|vs button, versus|contra, enfrentamiento
🈁|japanese here button, here|botón japonés aquí, koko
🔴|red circle, record|círculo rojo, grabando
🟠|orange circle, dot|círculo naranja, punto
🟡|yellow circle, dot|círculo amarillo, punto
🟢|green circle, online|círculo verde, en línea
🔵|blue circle, dot|círculo azul, punto
🟣|purple circle, dot|círculo morado, punto
🟤|brown circle, dot|círculo marrón, punto
⚫|black circle, dot|círculo negro, punto
⚪|white circle, dot|círculo blanco, punto
🟥|red square, block|cuadrado rojo, bloque
🟧|orange square, block|cuadrado naranja, bloque
🟨|yellow square, block|cuadrado amarillo, bloque
🟩|green square, block|cuadrado verde, bloque
🟦|blue square, block|cuadrado azul, bloque
🟪|purple square, block|cuadrado morado, bloque
🟫|brown square, block|cuadrado marrón, bloque
⬛|black large square, block|cuadrado negro grande, bloque
⬜|white large square, block|cuadrado blanco grande, bloque
🔶|large orange diamond, shape|rombo naranja grande, figura
🔷|large blue diamond, shape|rombo azul grande, figura
🔸|small orange diamond, shape|rombo naranja pequeño, figura
🔹|small blue diamond, shape|rombo azul pequeño, figura
🔺|red triangle pointed up, increase|triángulo rojo hacia arriba, sube
🔻|red triangle pointed down, decrease|triángulo rojo hacia abajo, baja
💠|diamond with a dot, shape|rombo con punto, figura
🔘|radio button, option|botón de opción, selección
🔳|white square button, shape|botón cuadrado blanco, figura
🔲|black square button, shape|botón cuadrado negro, figura
🏁|chequered flag, finish race|bandera a cuadros, meta carrera
🚩|triangular flag, red alert|banderín rojo, alerta
🎌|crossed flags, japan|banderas cruzadas, japón
🏴|black flag, dark|bandera negra, oscura
🏳️|white flag, surrender|bandera blanca, rendición
🏳️‍🌈|rainbow flag, pride|bandera arcoíris, orgullo
🏴‍☠️|pirate flag, jolly roger|bandera pirata, calavera
`;
export const SYMBOLS = `
→|right arrow, next|flecha derecha, siguiente
←|left arrow, back|flecha izquierda, atrás
↑|up arrow, rise|flecha arriba, subir
↓|down arrow, fall|flecha abajo, bajar
↔|left right arrow, both ways|flecha doble horizontal, ambos sentidos
↕|up down arrow, vertical|flecha doble vertical, arriba abajo
↖|north west arrow, diagonal|flecha diagonal noroeste, arriba izquierda
↗|north east arrow, diagonal|flecha diagonal noreste, arriba derecha
↘|south east arrow, diagonal|flecha diagonal sureste, abajo derecha
↙|south west arrow, diagonal|flecha diagonal suroeste, abajo izquierda
⇒|right double arrow, implies then|flecha doble derecha, implica entonces
⇐|left double arrow, implied by|flecha doble izquierda, implicado por
⇔|double arrow both ways, if and only if|flecha doble bidireccional, si y solo si
⇑|up double arrow, higher|flecha doble arriba, superior
⇓|down double arrow, lower|flecha doble abajo, inferior
⟶|long right arrow, next|flecha larga derecha, continúa
⟵|long left arrow, previous|flecha larga izquierda, anterior
↦|maps to arrow, function|flecha de asignación, función
↪|hook right arrow, redo|flecha con gancho derecha, rehacer
↩|hook left arrow, undo reply|flecha con gancho izquierda, deshacer
↻|clockwise arrow, reload|flecha circular horaria, recargar
↺|counterclockwise arrow, undo|flecha circular antihoraria, deshacer
➜|heavy arrow, go|flecha gruesa, ir
➤|arrowhead bullet, pointer|flecha de viñeta, puntero
➔|wide arrow, forward|flecha ancha, adelante
±|plus minus, tolerance|más menos, tolerancia
∓|minus plus, sign|menos más, signo
×|multiplication, times|multiplicación, por
÷|division, divide|división, dividir
−|minus sign, subtract|signo menos, restar
≠|not equal, different|distinto, no es igual
≈|almost equal, approximately|aproximadamente igual, casi
≡|identical to, equivalent|idéntico, equivalente
≤|less than or equal, max|menor o igual, máximo
≥|greater than or equal, min|mayor o igual, mínimo
≪|much less than, smaller|mucho menor, pequeño
≫|much greater than, bigger|mucho mayor, grande
∞|infinity, endless|infinito, sin fin
√|square root, radical|raíz cuadrada, radical
∛|cube root, radical|raíz cúbica, radical
∑|summation, sum sigma|sumatoria, suma sigma
∏|product, pi capital|productoria, producto
∫|integral, calculus|integral, cálculo
∮|contour integral, calculus|integral de contorno, cálculo
∂|partial derivative, calculus|derivada parcial, cálculo
∆|delta increment, change|incremento delta, cambio
∇|nabla, gradient|nabla, gradiente
∈|element of, in set|pertenece, elemento de
∉|not element of, outside set|no pertenece, fuera del conjunto
∋|contains member, set|contiene, conjunto
⊂|subset of, set|subconjunto, contenido en
⊃|superset of, set|superconjunto, contiene a
⊆|subset or equal, set|subconjunto o igual, incluido
⊇|superset or equal, set|superconjunto o igual, incluye
∪|union, set|unión, conjuntos
∩|intersection, set|intersección, conjuntos
∅|empty set, null|conjunto vacío, nulo
∀|for all, universal|para todo, universal
∃|there exists, existential|existe, existencial
¬|not sign, negation|negación, no lógico
∧|logical and, wedge|y lógico, conjunción
∨|logical or, vee|o lógico, disyunción
⊕|circled plus, xor|más en círculo, o exclusivo
∝|proportional to, ratio|proporcional, razón
∴|therefore, so|por lo tanto, entonces
∵|because, since|porque, ya que
∠|angle, geometry|ángulo, geometría
⊥|perpendicular, bottom|perpendicular, ortogonal
∥|parallel to, lines|paralelo, líneas
‰|per mille, thousand|por mil, tanto por mil
µ|micro sign, mu|micro, prefijo
$|dollar sign, money peso|signo dólar, dinero peso
€|euro, money|euro, moneda
£|pound sterling, money|libra esterlina, moneda
¥|yen yuan, money|yen yuan, moneda
¢|cent, money|centavo, céntimo
₹|rupee, india money|rupia, moneda india
₽|ruble, russia money|rublo, moneda rusa
₩|won, korea money|won, moneda coreana
₿|bitcoin, crypto|bitcóin, criptomoneda
₱|philippine peso, money|peso filipino, moneda
₲|guarani, paraguay money|guaraní, moneda paraguaya
₡|colon currency, costa rica|colón, moneda costarricense
₺|turkish lira, money|lira turca, moneda
₴|hryvnia, ukraine money|grivna, moneda ucraniana
₫|dong, vietnam money|dong, moneda vietnamita
₪|shekel, israel money|séquel, moneda israelí
₦|naira, nigeria money|naira, moneda nigeriana
¤|generic currency, money|moneda genérica, divisa
—|em dash, long dash|raya, guion largo
–|en dash, range|guion medio, rango
…|ellipsis, dots|puntos suspensivos, elipsis
«|left angle quote, guillemet|comillas angulares de apertura, latinas
»|right angle quote, guillemet|comillas angulares de cierre, latinas
“|left double quote, opening|comillas dobles de apertura, inglesas
”|right double quote, closing|comillas dobles de cierre, inglesas
‘|left single quote, opening|comilla simple de apertura, apóstrofo
’|right single quote, apostrophe|comilla simple de cierre, apóstrofo
„|low double quote, german|comillas bajas, alemanas
‚|low single quote, german|comilla simple baja, alemana
‹|single left angle quote, guillemet|comilla angular simple de apertura, menor
›|single right angle quote, guillemet|comilla angular simple de cierre, mayor
•|bullet, list dot|viñeta, punto de lista
·|middle dot, interpunct|punto medio, separador
‣|triangular bullet, list|viñeta triangular, lista
◦|white bullet, list|viñeta hueca, lista
§|section sign, law|sección, párrafo legal
¶|pilcrow, paragraph|calderón, párrafo
©|copyright, rights|derechos de autor, copia
®|registered, trademark|marca registrada, registro
™|trade mark, brand|marca comercial, marca
℠|service mark, brand|marca de servicio, servicio
°|degree, temperature|grado, temperatura
℃|celsius, temperature|grados celsius, centígrados
℉|fahrenheit, temperature|grados fahrenheit, temperatura
№|numero sign, number|número, numeral
†|dagger mark, footnote|daga tipográfica, nota al pie
‡|double dagger, footnote|doble daga, referencia
‽|interrobang, surprise question|interrobang, pregunta sorpresa
※|reference mark, note|marca de referencia, nota
⁂|asterism, separator|asterismo, separador
′|prime, feet minutes|prima, pies minutos
″|double prime, inches seconds|doble prima, pulgadas segundos
✓|check mark, done yes|check, marca de visto correcto
✔|heavy check mark, done|check grueso, verificado
✗|ballot x, wrong no|equis de error, incorrecto
✘|heavy ballot x, wrong|equis gruesa, mal
☐|empty checkbox, todo|casilla vacía, pendiente
☑|checked box, done|casilla con visto, hecho
☒|crossed box, rejected|casilla con equis, rechazado
⌘|command key, mac|tecla comando, mac
⌥|option key, alt|tecla opción, alternativa
⌃|control key, ctrl|tecla control, ctrl
⇧|shift key, uppercase|tecla mayúsculas, shift
⇪|caps lock key, uppercase|bloqueo de mayúsculas, fijar
⏎|return key, enter|tecla retorno, intro
↵|enter arrow, newline|flecha de intro, salto de línea
⌫|backspace key, delete|tecla retroceso, borrar
⌦|delete forward key, supr|tecla suprimir, eliminar
⇥|tab key, indent|tecla tabulador, sangría
⇤|back tab key, outdent|tabulador inverso, quitar sangría
⎋|escape key, esc|tecla escape, salir
␣|space symbol, blank|símbolo de espacio, barra espaciadora
⊞|windows key, start|tecla windows, inicio
☰|menu trigram, hamburger|menú, tres líneas
⋮|vertical ellipsis, more|tres puntos verticales, más opciones
⋯|horizontal ellipsis, more|tres puntos centrados, más
α|alpha, greek|alfa, griego
β|beta, greek|beta, letra griega
γ|gamma, greek|gamma, griego gama
δ|delta lowercase, greek|delta minúscula, griego
ε|epsilon, greek|épsilon, griego
ζ|zeta, greek|zeta, griego
η|eta, greek|eta, griego
θ|theta, greek angle|theta, griego ángulo
ι|iota, greek|iota, griego
κ|kappa, greek|kappa, griego
λ|lambda, greek function|lambda, griego función
μ|mu, greek|my, letra griega mu
ν|nu, greek|ny, griego nu
ξ|xi, greek|xi, griego
ο|omicron, greek|ómicron, griego
π|pi, greek circle|pi, griego círculo
ρ|rho, greek density|rho, griego densidad
σ|sigma, greek deviation|sigma, griego desviación
τ|tau, greek|tau, griego
υ|upsilon, greek|ípsilon, griego
φ|phi, greek golden|fi, griego áureo
χ|chi, greek|ji, griego chi
ψ|psi, greek psychology|psi, griego psicología
ω|omega lowercase, greek|omega minúscula, griego
Γ|gamma capital, greek|gamma mayúscula, griego
Δ|delta capital, greek change|delta mayúscula, griego cambio
Θ|theta capital, greek|theta mayúscula, griego
Λ|lambda capital, greek|lambda mayúscula, griego
Ξ|xi capital, greek|xi mayúscula, griego
Π|pi capital, greek|pi mayúscula, griego
Σ|sigma capital, greek sum|sigma mayúscula, griego suma
Φ|phi capital, greek|fi mayúscula, griego
Ψ|psi capital, greek|psi mayúscula, griego
Ω|omega capital, greek ohm|omega mayúscula, griego ohmio
½|one half, fraction|un medio, fracción mitad
⅓|one third, fraction|un tercio, fracción
⅔|two thirds, fraction|dos tercios, fracción
¼|one quarter, fraction|un cuarto, fracción
¾|three quarters, fraction|tres cuartos, fracción
⅕|one fifth, fraction|un quinto, fracción
⅖|two fifths, fraction|dos quintos, fracción
⅗|three fifths, fraction|tres quintos, fracción
⅘|four fifths, fraction|cuatro quintos, fracción
⅙|one sixth, fraction|un sexto, fracción
⅚|five sixths, fraction|cinco sextos, fracción
⅛|one eighth, fraction|un octavo, fracción
⅜|three eighths, fraction|tres octavos, fracción
⅝|five eighths, fraction|cinco octavos, fracción
⅞|seven eighths, fraction|siete octavos, fracción
⁰|superscript zero, power|superíndice cero, potencia
¹|superscript one, power|superíndice uno, potencia
²|superscript two, squared|superíndice dos, cuadrado
³|superscript three, cubed|superíndice tres, cubo
⁴|superscript four, power|superíndice cuatro, potencia
⁵|superscript five, power|superíndice cinco, potencia
⁶|superscript six, power|superíndice seis, potencia
⁷|superscript seven, power|superíndice siete, potencia
⁸|superscript eight, power|superíndice ocho, potencia
⁹|superscript nine, power|superíndice nueve, potencia
⁺|superscript plus, power|superíndice más, exponente
⁻|superscript minus, power|superíndice menos, exponente
ⁿ|superscript n, power|superíndice n, exponente
₀|subscript zero, index|subíndice cero, índice
₁|subscript one, index|subíndice uno, índice
₂|subscript two, index|subíndice dos, índice
₃|subscript three, index|subíndice tres, índice
₄|subscript four, index|subíndice cuatro, índice
₅|subscript five, index|subíndice cinco, índice
₆|subscript six, index|subíndice seis, índice
₇|subscript seven, index|subíndice siete, índice
₈|subscript eight, index|subíndice ocho, índice
₉|subscript nine, index|subíndice nueve, índice
★|black star, favorite rating|estrella rellena, favorito
☆|white star, rating|estrella vacía, valoración
✦|four pointed star, sparkle|estrella de cuatro puntas, destello
✧|hollow four pointed star, sparkle|estrella hueca de cuatro puntas, brillo
✪|circled star, badge|estrella en círculo, insignia
✱|heavy asterisk, star|asterisco grueso, estrella
✿|black florette, flower|flor rellena, adorno
❀|white florette, flower|flor hueca, adorno
❤|heart symbol, love|símbolo de corazón, amor
♡|white heart symbol, love|corazón hueco, cariño
♪|eighth note, music|corchea, música
♫|beamed notes, music|corcheas unidas, melodía
♩|quarter note, music|negra, nota musical
♭|flat, music|bemol, música
♯|sharp, music|sostenido, música
■|black square, shape|cuadrado relleno, figura
□|white square, shape|cuadrado hueco, figura
▪|small black square, bullet|cuadradito relleno, viñeta
▫|small white square, bullet|cuadradito hueco, viñeta
▲|black up triangle, shape|triángulo arriba, figura
△|white up triangle, shape|triángulo hueco arriba, figura
▼|black down triangle, shape|triángulo abajo, figura
▽|white down triangle, shape|triángulo hueco abajo, figura
▶|black right triangle, play|triángulo derecha, reproducir
◀|black left triangle, back|triángulo izquierda, atrás
●|black circle, dot|círculo relleno, punto
○|white circle, ring|círculo hueco, anillo
◉|fisheye, selected|círculo con punto, seleccionado
◆|black diamond, shape|rombo relleno, figura
◇|white diamond, shape|rombo hueco, figura
◐|half circle, contrast|medio círculo, contraste
█|full block, bar|bloque completo, barra
▓|dark shade, block|sombreado oscuro, bloque
▒|medium shade, block|sombreado medio, bloque
░|light shade, block|sombreado claro, bloque
─|box horizontal line, divider|línea horizontal, separador
│|box vertical line, divider|línea vertical, separador
├|box tee right, tree|rama de árbol, ramificación
└|box corner, tree|esquina de árbol, última rama
ñ|n with tilde, spanish|eñe, español
Ñ|capital n with tilde, spanish|eñe mayúscula, español
¿|inverted question mark, spanish|abrir interrogación, signo de pregunta
¡|inverted exclamation mark, spanish|abrir exclamación, signo de admiración
á|a acute, accent|a con tilde, acento
é|e acute, accent|e con tilde, acento
í|i acute, accent|i con tilde, acento
ó|o acute, accent|o con tilde, acento
ú|u acute, accent|u con tilde, acento
ü|u diaeresis, umlaut|u con diéresis, pingüino
Á|capital a acute, accent|a mayúscula con tilde, acento
É|capital e acute, accent|e mayúscula con tilde, acento
Í|capital i acute, accent|i mayúscula con tilde, acento
Ó|capital o acute, accent|o mayúscula con tilde, acento
Ú|capital u acute, accent|u mayúscula con tilde, acento
Ü|capital u diaeresis, umlaut|u mayúscula con diéresis, acento
ç|c cedilla, french|cedilla, francés portugués
ª|feminine ordinal, first|ordinal femenino, primera
º|masculine ordinal, first|ordinal masculino, primero
`;
export const KAOMOJI = `
¯\\_(ツ)_/¯|shrug, dunno whatever|encogerse de hombros, no sé ni idea
(╯°□°)╯︵ ┻━┻|table flip, angry rage|voltear la mesa, enojo furia
┬─┬ノ( º _ ºノ)|put table back, calm|acomodar la mesa, calma
┻━┻ ︵ヽ(°□°ヽ)|flip table left, rage|volcar la mesa, rabia
( ͡° ͜ʖ ͡°)|lenny face, smirk|cara lenny, pícaro
ಠ_ಠ|look of disapproval, stare|mirada de desaprobación, serio
ʕ•ᴥ•ʔ|bear, cute animal|oso, tierno
(•‿•)|happy, smile|feliz, sonrisa
(◕‿◕)|happy cute, smile|alegre tierno, sonrisa
(＾▽＾)|joyful, laugh happy|alegre, risa feliz
ヽ(・∀・)ﾉ|yay, excited happy|yupi, emocionado feliz
\\(^o^)/|hooray, celebrate|viva, celebrar
(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧|magic sparkles, happy|magia con brillos, alegría
(づ｡◕‿‿◕｡)づ|hug, cuddle|abrazo, cariño
(つ≧▽≦)つ|big hug, love|abrazo fuerte, amor
(♥‿♥)|love eyes, crush|enamorado, amor
(｡♥‿♥｡)|in love, heart|ojos de amor, corazón
(´∀｀)♡|love, affection|amor, afecto
( ˘ ³˘)♥|kiss, love|beso, amor
(ಥ﹏ಥ)|cry, sad tears|llorar, triste lágrimas
(╥﹏╥)|crying, sob|llanto, pena
(T_T)|tears, sad|lágrimas, tristeza
(｡•́︿•̀｡)|sad, pout|triste, puchero
(>_<)|frustrated, ouch|frustración, ay
(╬ಠ益ಠ)|furious, angry|furioso, enojado
ヽ(ಠ_ಠ)ノ|annoyed, why|fastidio, por qué
(¬_¬)|side eye, suspicious|mirada de reojo, sospecha
(⊙_⊙)|shocked, stare|impactado, sorpresa
(°o°)|surprised, wow|sorprendido, asombro
(・_・;)|nervous, sweat|nervioso, sudor
(^_^;)|awkward, sheepish|incómodo, apenado
(⌐■_■)|cool, sunglasses deal with it|genial, gafas de sol
•_•)>⌐■-■|putting on sunglasses, cool|poniéndose las gafas, estilo
(•̀ᴗ•́)و|you can do it, determined|tú puedes, ánimo decidido
ᕦ(ò_óˇ)ᕤ|strong, flex muscles|fuerte, músculos
(☞ﾟヮﾟ)☞|finger guns, you|señalar con los dedos, tú
☜(ﾟヮﾟ☜)|finger guns left, you|señalar a la izquierda, vos
(¬‿¬)|smug, sly|pillo, picardía
(•ω•)|cute face, neutral|carita tierna, linda
(=^・ω・^=)|cat, meow|gato, miau
▼・ᴥ・▼|dog, puppy|perro, cachorro
<コ:彡|squid, sea|calamar, mar
><(((º>|fish, sea|pez, pescado
(－_－) zzZ|sleeping, tired|durmiendo, sueño
(x_x)|dead, knocked out|muerto, noqueado
(￣ヘ￣)|unimpressed, grumpy|disgustado, gruñón
m(_ _)m|sorry, bow apology|perdón, disculpa reverencia
(^_-)☆|wink, star|guiño, estrella
o/|wave, hello hi|saludo, hola
༼ つ ◕_◕ ༽つ|gimme, take my energy|dame, toma mi energía
(ง'̀-'́)ง|fight, ready|pelea, listo para pelear
ᕕ( ᐛ )ᕗ|happy walk, leaving|caminar contento, me voy
`;
