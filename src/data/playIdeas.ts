/**
 * One play idea per skill of the skills list (src/lib/skills.ts), keyed by skill id. The skills and
 * their ages come from the CDC and Singapore checklists; the ideas are baeblove's own words for
 * practising them, with things found at home. `activity` is a name from APP_CONFIG.activities, so
 * Start can run the Activity timer with it.
 */
export interface PlayIdea {
  title: string;
  how: string;
  activity: 'Play' | 'Tummy time' | 'Singing' | 'Reading';
}

export const PLAY_IDEAS: Record<string, PlayIdea> = {
  // Birth to 3 months
  m2_soc_3: { title: 'Face to face', how: 'Hold baby about 20 to 30 cm from your face and stay still. Let baby look for as long as they want.', activity: 'Play' },
  m2_soc_2: { title: 'Smile and wait', how: 'Smile and talk softly, then pause for a few seconds so baby can answer.', activity: 'Play' },
  m2_lang_2: { title: 'Sing from different sides', how: 'Sing quietly from one side, then from the other. Look for baby going still or turning.', activity: 'Singing' },
  m2_mov_3: { title: 'Kick time', how: 'Lay baby on their back on a flat mat with legs free, and talk while they kick.', activity: 'Play' },
  m2_mov_1: { title: 'Tummy time on your chest', how: 'Lean back, lay baby on your chest and talk, so baby lifts the head to find you.', activity: 'Tummy time' },
  m2_lang_1: { title: 'Copy the sounds', how: 'When baby makes a sound, make the same one back, then wait.', activity: 'Play' },
  m2_soc_1: { title: 'One calm song', how: 'Hold baby close and sing the same slow song each time.', activity: 'Singing' },
  m2_cog_1: { title: 'Walk past slowly', how: 'Move slowly from one side of baby to the other while talking, and let the eyes follow.', activity: 'Play' },
  m2_cog_2: { title: 'One bold picture', how: 'Hold a black and white picture about 20 to 30 cm away and keep it still.', activity: 'Play' },
  m2_mov_2: { title: 'Stroke the hand', how: 'Stroke the back of the hand until it opens, then offer your finger to hold.', activity: 'Play' },
  'sg-followsMidline': { title: 'Follow my face', how: 'Baby on the back. Start at one side, about 20 to 30 cm away, and move slowly to the middle.', activity: 'Play' },
  'sg-followsPastMidline': { title: 'Move a toy slowly across', how: 'Baby on the back. Move a bright toy, about 20 to 30 cm away, slowly from one side past the middle.', activity: 'Play' },
  'sg-head45': { title: 'Down at eye level', how: 'Baby on the tummy on a firm mat. Lie in front, face to face, and talk so baby lifts the head.', activity: 'Tummy time' },
  'sg-handsTogether': { title: 'Hands to the middle', how: 'Gently bring both hands together over the chest and clap them softly to a song.', activity: 'Singing' },
  // 4 to 6 months
  'sg-graspsRattle': { title: 'Rattle in the hand', how: 'Touch a light rattle to the fingers and let baby hold it for a few seconds.', activity: 'Play' },
  m4_soc_1: { title: 'Wait for the smile', how: 'Sit close, look at baby and stay quiet. Smile back as soon as baby smiles first.', activity: 'Play' },
  m4_soc_2: { title: 'Funny sounds', how: 'Make a silly sound, pause, and make it again when baby looks at you.', activity: 'Play' },
  m4_soc_3: { title: 'Answer every call', how: 'When baby moves or makes a sound to get you, look and answer each time.', activity: 'Play' },
  m4_lang_1: { title: 'Long vowels', how: 'Say “oooo” and “aahh” slowly, face to face, then wait for a turn.', activity: 'Play' },
  m4_lang_3: { title: 'Talk in turns', how: 'Say a short sentence, wait about 5 seconds, and answer whatever baby says.', activity: 'Play' },
  m4_lang_2: { title: 'Voice from the side', how: 'Call softly from one side, out of sight, and greet baby when they turn.', activity: 'Play' },
  m4_cog_3: { title: 'Look at the hands', how: 'Hold baby’s own hand where they can see it and wiggle the fingers gently.', activity: 'Play' },
  m4_mov_3: { title: 'Something to hold', how: 'Put a soft toy or ring in the hand, then change hands.', activity: 'Play' },
  m4_mov_4: { title: 'Toy to bat', how: 'Hold a toy above the chest, within reach, and let baby swing at it. Do not leave it hanging in the cot.', activity: 'Play' },
  m4_mov_5: { title: 'Hands free', how: 'Leave the hands uncovered while awake, so baby can bring them to the mouth.', activity: 'Play' },
  m4_mov_2: { title: 'Rolled towel under the chest', how: 'On the tummy, put a small rolled towel under the chest, arms in front, with a toy to look at. Stay beside baby.', activity: 'Tummy time' },
  m4_mov_1: { title: 'Look around together', how: 'Hold baby upright against you, one hand near the head, and walk slowly around the room.', activity: 'Play' },
  'sg-follows180': { title: 'Side to side', how: 'Baby on the back. Move a toy slowly in a half circle, from one side all the way to the other.', activity: 'Play' },
  m6_soc_3: { title: 'Kiss the tummy', how: 'Kiss or blow on the tummy, stop, and do it again when baby looks for more.', activity: 'Play' },
  'sg-head90': { title: 'Toy a little higher', how: 'On the tummy, hold a toy just above eye level so baby looks up.', activity: 'Tummy time' },
  m6_mov_1: { title: 'Roll towards the toy', how: 'On the tummy, move a toy slowly to one side and up, so baby follows it and tips over. Stay beside baby.', activity: 'Tummy time' },
  'sg-excitesToy': { title: 'Show, hide, show', how: 'Show a favourite toy, hide it behind you, then bring it back.', activity: 'Play' },
  m6_cog_2: { title: 'Just within reach', how: 'Hold a toy where baby can touch it with a stretch, and wait.', activity: 'Play' },
  'sg-bearsWeight': { title: 'Stand on your lap', how: 'Hold baby under the arms, feet on your lap, for a few seconds at a time.', activity: 'Play' },
  m6_soc_2: { title: 'Mirror play', how: 'Sit in front of a mirror together and point to baby, then to yourself.', activity: 'Play' },
  m6_lang_1: { title: 'Your turn, my turn', how: 'Repeat the sound baby makes, wait, then add a new one.', activity: 'Play' },
  m6_lang_2: { title: 'Blow raspberries', how: 'Blow a raspberry where baby can see your lips, and wait for a try.', activity: 'Play' },
  m6_mov_2: { title: 'Sit with hands down', how: 'Sit baby on the floor between your legs, hands on the mat, with a toy in front.', activity: 'Play' },
  m6_mov_3: { title: 'Reach up on the tummy', how: 'On the tummy, hold a toy in front and above so baby pushes up on the arms.', activity: 'Tummy time' },
  'sg-worksForToy': { title: 'A little further away', how: 'Put a toy just out of reach on the floor and let baby work for it.', activity: 'Play' },
  // 7 to 12 months
  m9_cog_1: { title: 'Where did it go?', how: 'Drop a soft toy beside baby, ask where it went, and look for it together.', activity: 'Play' },
  m9_mov_4: { title: 'One more toy', how: 'When one hand is full, offer a second toy to the same hand.', activity: 'Play' },
  m9_mov_1: { title: 'Sit and play', how: 'Sit baby on the floor with toys around them and stay close behind.', activity: 'Play' },
  m9_lang_2: { title: 'Call the name', how: 'Call baby’s name from across the room and greet them when they look.', activity: 'Play' },
  m9_soc_4: { title: 'Peek-a-boo', how: 'Hide your face behind your hands, wait a second, and come back.', activity: 'Play' },
  m9_lang_1: { title: 'Mama, baba, dada', how: 'Say one sound over and over, slowly, then wait for a try.', activity: 'Play' },
  m9_cog_2: { title: 'Bang two spoons', how: 'Give baby a wooden spoon for each hand and bang yours together first.', activity: 'Play' },
  'sg-imitatesSpeech': { title: 'Copy me', how: 'Say a short sound, look at baby and wait. Praise any try.', activity: 'Play' },
  m9_mov_2: { title: 'Toy on the sofa', how: 'Put a toy on a low, steady seat so baby pulls up to get it. Stay within reach.', activity: 'Play' },
  m12_lang_1: { title: 'Wave to everyone', how: 'Wave and say bye-bye each time someone or something leaves.', activity: 'Play' },
  'sg-clapsHands': { title: 'Clapping song', how: 'Sing a clapping song slowly, then stop and see if baby claps.', activity: 'Singing' },
  m12_soc_1: { title: 'Pat-a-cake', how: 'Play the same hand game each day and pause before the best part.', activity: 'Singing' },
  m12_cog_1: { title: 'In and out', how: 'Drop large blocks in a bowl, tip them out, and give baby a turn.', activity: 'Play' },
  m12_cog_2: { title: 'Toy under a cloth', how: 'Cover a toy with a small cloth while baby watches, and ask where it is.', activity: 'Play' },
  m12_mov_2: { title: 'Along the sofa', how: 'Put toys along the sofa so baby steps sideways from one to the next.', activity: 'Play' },
  m12_lang_2: { title: 'Name the photos', how: 'Look at family photos and say each name slowly.', activity: 'Reading' },
};
