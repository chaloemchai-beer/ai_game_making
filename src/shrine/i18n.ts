/**
 * English and Thai text. Code keeps writing short English lines; every line passes through `tr` where it reaches the
 * screen. Numbers are lifted out first, so 'Beacon 2/3' finds the entry 'Beacon #/#'.
 * An entry is [English shown, Thai]. A missing entry shows the source line as is.
 */
export type Lang = 'en' | 'th';
let lang: Lang = 'en';
export const getLang = () => lang;

const D: Record<string, [string, string]> = {
  // the four cities
  'Reach the pillar at the heart of the city to reveal its map': ['Reach the pillar at the heart of the city to reveal its map', 'ไปให้ถึงเสาหลักใจกลางเมืองเพื่อเปิดแผนที่'], 'City map unlocked (M)': ['City map unlocked. Press M', 'ปลดล็อกแผนที่เมืองแล้ว กด M'],
  Portal: ['Portal', 'ประตูมิติ'], 'City pillar': ['City pillar', 'เสาหลักของเมือง'], 'Fire to light': ['Fire to light', 'ไฟที่ต้องจุด'],
  "The Verdant Reach": ["The Verdant Reach", "แดนเวอร์แดนต์"],
  "The Old City": ["The Old City", "เมืองเก่า"],
  "What the world built before": ["What the world built before us.", "สิ่งที่โลกใบก่อนสร้างไว้"],
  "Cinderhold": ["Cinderhold", "นครเพลิงซินเดอร์โฮลด์"],
  "The forge that would not go cold": ["The forge that would not go cold.", "เตาหลอมที่ไม่ยอมมอดดับ"],
  "Rimeholt": ["Rimeholt", "นครน้ำแข็งไรม์โฮลต์"],
  "Where the last winter is kept": ["Where the last winter is kept.", "ที่เก็บรักษาฤดูหนาวสุดท้าย"],
  "Mirror Meadow": ["Mirror Meadow", "ทุ่งสายน้ำเงา"],
  "Downhill, all the streams run one way": ["Every stream here runs the same way.", "สายน้ำทุกสายที่นี่ไหลไปทางเดียวกัน"],
  "The road out to the old city": ["The road out to the old city.", "ถนนสายเก่าสู่เมืองเก่า"],
  "Quarter Overlook": ["Quarter Overlook", "จุดชมวิวย่านสนิม"],
  "Press E to take in the view from Quarter Overlook": ["Survey the land", "กวาดตามองแผ่นดิน"],
  "Press E to enter The Old City": ["Enter the Old City", "เข้าเมืองเก่า"],
  "Press E to enter Mirrormere": ["Enter Mirrormere", "เข้านครมิเรอร์เมียร์"],
  "Press E to enter Cinderhold": ["Enter Cinderhold", "เข้านครเพลิง"],
  "Press E to enter Rimeholt": ["Enter Rimeholt", "เข้านครน้ำแข็ง"],
  "Old City: burn out the nests #/#": ["Old City: cut down the nests #/#", "เมืองเก่า: ฟันทำลายรังมลทิน #/#"],
  "Nest destroyed (#/#)": ["Nest destroyed  #/#", "ทำลายรังแล้ว  #/#"],
  "Cinderhold: relight the furnaces #/#": ["Cinderhold: relight the furnaces #/#", "นครเพลิง: จุดเตาหลอมคืน #/#"],
  "Press E to relight the furnace": ["Relight the furnace", "จุดเตาหลอม"],
  "The Blight is feeding on this furnace. Clear its guards first": ["The furnace is guarded", "เตาหลอมยังถูกเฝ้าอยู่"],
  "Furnace relit (#/#)": ["Furnace relit  #/#", "จุดเตาหลอมแล้ว  #/#"],
  "Rimeholt: kindle the hearths #/#": ["Rimeholt: kindle the hearths #/#", "นครน้ำแข็ง: จุดกองไฟ #/#"],
  "Press E to kindle the hearth": ["Kindle the hearth", "จุดกองไฟ"],
  "The Blight has smothered this hearth. Clear its guards first": ["The hearth is guarded", "กองไฟยังถูกเฝ้าอยู่"],
  "Hearth kindled (#/#)": ["Hearth kindled  #/#", "จุดกองไฟแล้ว  #/#"],
  "The city is at peace. The portal leads back out": ["The city is at peace", "เมืองนี้สงบแล้ว"],
  "The towers remember the sun.": ["The towers remember the sun.", "หอสูงยังจำดวงตะวันได้"],
  "The mountain draws breath.": ["The mountain draws breath.", "ภูเขาสูดลมหายใจ"],
  "Under the ice, a light turns over in its sleep.": ["Under the ice, a light turns over in its sleep.", "ใต้น้ำแข็ง แสงหนึ่งพลิกตัวในยามหลับ"],
  "The Emberheart is yours! Your blade hits 25% harder": ["Emberheart: your blade hits 25% harder", "หัวใจเพลิง: ดาบแรงขึ้น 25%"],
  "The Frostheart is yours! Verdant Judgment charges 60% faster": ["Frostheart: your ultimate charges 60% faster", "หัวใจเหมันต์: ท่าไม้ตายชาร์จเร็วขึ้น 60%"],
  "The Emberheart": ["The Emberheart", "หัวใจเพลิง"],
  "The Frostheart": ["The Frostheart", "หัวใจเหมันต์"],
  "They hammered the beacons here, all three. They banked my fire when they left and told it to wait. Your blade is cold, little one. Hold it here.": ["They hammered all three beacons here. When they left they banked my fire and told it to wait. Your blade is cold. Hold it here.", "ประภาคารทั้งสามถูกตีขึ้นที่นี่ ตอนจากไปพวกเขากลบไฟข้าไว้แล้วสั่งให้รอ ดาบเจ้าเย็นเฉียบ ยื่นมาตรงนี้"],
  "We froze one day so it could not be taken: the last good one. You have let it run on. Keep the stillness. It will sharpen you.": ["We froze one day so it could not be taken. The last good one. You have let it run on. Keep the stillness.", "เราแช่แข็งวันหนึ่งไว้ไม่ให้ใครพรากไป วันดี ๆ วันสุดท้าย เจ้าปล่อยให้มันเดินต่อแล้ว จงเก็บความนิ่งนี้ไว้"],
  "Ferry ledger": ["Ferry ledger", "สมุดบัญชีเรือข้ามฟาก"],
  "Every family is listed with the day they came down the steps. The last line reads: \"Gates open. Let it in.\"": ["Every family, and the day they came down the steps. The last line: \"Gates open. Let it in.\"", "ชื่อทุกครอบครัวกับวันที่เดินลงบันไดมา บรรทัดสุดท้ายเขียนว่า \"เปิดประตู ปล่อยให้มันเข้ามา\""],
  "Glass diver": ["Glass diver", "นักดำน้ำแก้ว"],
  "A child's toy: a glass diver in a bottle. Press the cork and he sinks. Let go and he always comes back.": ["A glass diver in a bottle. Press the cork and he sinks. Let go and he always comes back.", "นักดำน้ำแก้วในขวด กดจุกแล้วเขาจะจม พอปล่อยมือเขาจะลอยกลับมาเสมอ"],
  "Bell-keeper's note": ["Bell-keeper's note", "บันทึกคนเฝ้าระฆัง"],
  "\"Three bells, one breath. Ring them when the world above is green again, and we will hear.\"": ["\"Three bells, one breath. Ring them when the world above is green again. We will hear.\"", "\"ระฆังสามใบ ลมหายใจเดียว ลั่นเมื่อโลกข้างบนเขียวอีกครั้ง แล้วพวกเราจะได้ยิน\""],
  "Smith's tally": ["Smith's tally", "รอยขีดของช่างตีเหล็ก"],
  "Scratched in the wall: \"Beacon the first, forty days. Beacon the second, sixty. Beacon the third, as long as it takes.\"": ["\"Beacon the first, forty days. Beacon the second, sixty. Beacon the third, as long as it takes.\"", "\"ประภาคารแรก สี่สิบวัน ประภาคารที่สอง หกสิบวัน ประภาคารที่สาม นานเท่าที่ต้องใช้\""],
  "Broken hammer": ["Broken hammer", "ค้อนหัก"],
  "The head is worn to the shape of a hand. Someone went on using it after the handle broke.": ["Worn to the shape of a hand. Someone went on using it after the handle broke.", "หัวค้อนสึกเป็นรูปมือ มีคนใช้มันต่อแม้ด้ามจะหักไปแล้ว"],
  "Apprentice's letter": ["Apprentice's letter", "จดหมายของเด็กฝึกงาน"],
  "\"Mother, the mountain is warm even in snow. They say the ice city trades us frost for fire. I have never seen snow.\"": ["\"Mother, the mountain is warm. They say the ice city trades us frost for fire. I have never seen snow.\"", "\"แม่ครับ ภูเขาที่นี่อุ่นมาก เขาว่าเมืองน้ำแข็งเอาความเย็นมาแลกไฟกับเรา ผมยังไม่เคยเห็นหิมะเลย\""],
  "Frozen music box": ["Frozen music box", "กล่องดนตรีที่แข็งค้าง"],
  "The cylinder is locked in ice. Three notes have been played. The fourth has been waiting three hundred years.": ["Locked in ice after three notes. The fourth has been waiting three hundred years.", "แข็งค้างหลังเล่นไปสามโน้ต โน้ตที่สี่รอมาสามร้อยปีแล้ว"],
  "Warden's log": ["Warden's log", "บันทึกผู้พิทักษ์"],
  "\"Day 1 of the long winter. Nobody is afraid. Day 2 of the long winter.\" The rest of the pages are blank.": ["\"Day 1 of the long winter. Nobody is afraid. Day 2 of the long winter.\" The rest is blank.", "\"วันที่ 1 ของฤดูหนาวอันยาวนาน ไม่มีใครกลัว วันที่ 2 ของฤดูหนาวอันยาวนาน\" หน้าที่เหลือว่างเปล่า"],
  "Red scarf": ["Red scarf", "ผ้าพันคอแดง"],
  "Knitted too long, for someone who was still growing. It is stiff with frost and as bright as the day it was made.": ["Knitted too long, for someone still growing. Stiff with frost, and as bright as new.", "ถักไว้ยาวเกินตัว เผื่อคนที่ยังโตได้อีก แข็งเพราะน้ำค้าง แต่สียังสดเหมือนใหม่"],
  "Old Radio": ["Radio", "วิทยุ"],
  "Tin Robot": ["Tin Robot", "หุ่นสังกะสี"],
  "Faded Photo": ["Photograph", "รูปถ่าย"],
  "City portal": ["City portal", "ประตูเมือง"],
  "A portal to one of the four cities round the Ancient Tree.": ["A portal to one of the four cities round the Ancient Tree.", "ประตูมิติสู่หนึ่งในสี่เมืองรอบต้นไม้โบราณ"],
  "City": ["City", "เมือง"],
  "Saved": ["Saved", "กอบกู้แล้ว"],
  "Press E to examine Old Radio": ["Look closer: Radio", "ดูวิทยุ"],
  "Press E to examine Tin Robot": ["Look closer: Tin Robot", "ดูหุ่นสังกะสี"],
  "Press E to examine Faded Photo": ["Look closer: Photograph", "ดูรูปถ่าย"],
  "Press E to examine Ferry ledger": ["Look closer: Ferry ledger", "ดูสมุดบัญชีเรือข้ามฟาก"],
  "Press E to examine Glass diver": ["Look closer: Glass diver", "ดูนักดำน้ำแก้ว"],
  "Press E to examine Bell-keeper's note": ["Look closer: Bell-keeper's note", "ดูบันทึกคนเฝ้าระฆัง"],
  "Press E to examine Smith's tally": ["Look closer: Smith's tally", "ดูรอยขีดของช่างตีเหล็ก"],
  "Press E to examine Broken hammer": ["Look closer: Broken hammer", "ดูค้อนหัก"],
  "Press E to examine Apprentice's letter": ["Look closer: Apprentice's letter", "ดูจดหมายของเด็กฝึกงาน"],
  "Press E to examine Frozen music box": ["Look closer: Frozen music box", "ดูกล่องดนตรีที่แข็งค้าง"],
  "Press E to examine Warden's log": ["Look closer: Warden's log", "ดูบันทึกผู้พิทักษ์"],
  "Press E to examine Red scarf": ["Look closer: Red scarf", "ดูผ้าพันคอแดง"],
  // regions
  'Verdant Reach': ['Verdant Reach', 'แดนเวอร์แดนต์'],
  'Heartwood Hollow': ['Heartwood Hollow', 'หุบแก่นไม้'], 'Where the Ancient Tree sleeps': ['The Ancient Tree stands here, and does not wake.', 'ต้นไม้โบราณยืนอยู่ที่นี่ และยังไม่ตื่น'],
  'Mossbrook Trail': ['Mossbrook Trail', 'ทางสู่มอสบรูค'], 'The road to a hidden village': ['The road to a hidden village.', 'ถนนสู่หมู่บ้านที่ซ่อนอยู่'],
  'Thornspire Heights': ['Thornspire Heights', 'ผาหนามสูง'], 'Cliffs above the falling river': ['Cliffs above the falling river.', 'หน้าผาเหนือแม่น้ำที่ทิ้งตัวลง'],
  'Ashen Grove': ['Ashen Grove', 'ดงเถ้าถ่าน'], 'The wood the Blight burned grey': ['The wood the Blight burned grey.', 'ป่าที่มลทินเผาจนเป็นสีเทา'],
  Mirrormere: ['Mirrormere', 'นครมิเรอร์เมียร์'], 'The city that learned to breathe water': ['A city that chose the water over the Blight.', 'นครที่ยอมจมน้ำ ดีกว่ายอมมลทิน'],
  'Riverbend Isle': ['Riverbend Isle', 'เกาะคุ้งน้ำ'], 'Cut off by the river, waiting for a bridge': ['Cut off since the bridge went down.', 'ถูกตัดขาดตั้งแต่สะพานพังลง'],
  'Rusted Quarter': ['Rusted Quarter', 'ย่านสนิม'], 'Ruins of the world before': ['Ruins of the world before.', 'ซากของโลกใบก่อน'],
  'Dawnroot Glade': ['Dawnroot Glade', 'ลานรากอรุณ'], 'Where Wren first woke': ['Where Wren opened their eyes.', 'ที่ซึ่งเร็นลืมตาขึ้น'],
  'Frostveil Ridge': ['Frostveil Ridge', 'สันเขาม่านเหมันต์'], 'Where the old winter never left': ['The old winter never left.', 'ฤดูหนาวเก่าแก่ที่ไม่เคยจากไป'],
  'Greywatch Weald': ['Greywatch Weald', 'ป่าเฝ้าหิน'], 'Standing stones older than the shrine': ['Standing stones, older than the shrine.', 'หินตั้งที่เก่าแก่กว่าศาลเจ้า'],
  'Sunfall Downs': ['Sunfall Downs', 'ทุ่งตะวันลับ'], 'Open fields no one harvests': ['Fields with no one left to reap them.', 'ทุ่งที่ไม่เหลือใครมาเก็บเกี่ยว'],
  'Amberfell March': ['Amberfell March', 'ชายแดนอำพัน'], 'A battlefield gone to bracken': ['A battlefield gone to bracken.', 'สมรภูมิที่เหลือเพียงพงเฟิร์น'],
  'Rootbound Hollow': ['Rootbound Hollow', 'โพรงรากพัน'], Mossbrook: ['Mossbrook', 'หมู่บ้านมอสบรูค'],
  'Thornspire Cliff': ['Thornspire Cliff', 'ชะง่อนผาหนาม'], 'Riverbend Bluff': ['Riverbend Bluff', 'เนินคุ้งน้ำ'], 'Old Plaza Steps': ['Old Plaza Steps', 'บันไดลานเก่า'], 'Mirrormere Landing': ['Mirrormere Landing', 'ท่ามิเรอร์เมียร์'],
  // guardians
  'Thorn Husk': ['Thorn Husk', 'ซากหนาม'], 'Last Sentry of the Spire': ['Last sentry of the spire', 'ยามคนสุดท้ายแห่งผาหนาม'],
  'Blight Heart': ['Blight Heart', 'หัวใจมลทิน'], 'What the Grove Became': ['What the grove became', 'สิ่งที่ดงไม้กลายเป็น'],
  'Mirestone Warden': ['Mirestone Warden', 'ผู้คุมศิลาโคลน'], 'Breaker of the Ring': ['Breaker of the ring', 'ผู้ทลายวงแหวน'],
  'Blight Core': ['Blight Core', 'แก่นมลทิน'],
  // objectives and prompts
  'Beacons #/#': ['Beacons #/#', 'ประภาคาร #/#'],
  'Follow the purple beams to the beacons': ['Find the beacons beneath the violet light', 'ตามหาประภาคารใต้ลำแสงสีม่วง'],
  'Destroy the Blight Core at the Ancient Tree': ['Destroy the Blight Core at the Ancient Tree', 'ทำลายแก่นมลทินที่ต้นไม้โบราณ'],
  'Awaken the Ancient Beacons (#/#)': ['Light the ancient beacons (#/#)', 'จุดประภาคารโบราณ (#/#)'],
  'Mirrormere: ring the Tide Bells #/#': ['Mirrormere: ring the Tide Bells #/#', 'มิเรอร์เมียร์: ลั่นระฆังน้ำขึ้น #/#'],
  'Press E to open the chest': ['Open chest', 'เปิดหีบ'], 'Sealed until the camp is cleared': ['Sealed. The camp still stands.', 'ปิดผนึกอยู่ ต้องกวาดล้างค่ายก่อน'],
  'Press E to take the Sunstone': ['Take the Sunstone', 'หยิบศิลาตะวัน'], 'Black thorns seal the Sunstone. Destroy the Blight Nests (#/#)': ['Sealed by thorns. Nests destroyed #/#', 'หนามดำปิดผนึกไว้ ทำลายรังแล้ว #/#'],
  'Press E to ring the Tide Bell': ['Ring the bell', 'ลั่นระฆัง'], 'The Blight has silenced this bell. Clear its guards first': ['The bell is guarded', 'ระฆังยังถูกเฝ้าอยู่'],
  'Press E to enter Rootbound Hollow': ['Enter Rootbound Hollow', 'เข้าโพรงรากพัน'], 'Press E to enter Mossbrook': ['Enter Mossbrook', 'เข้ามอสบรูค'],
  'Press E to awaken the beacon': ['Light the beacon', 'จุดประภาคาร'], 'Push the stone block onto the glowing plate': ['Push the block onto the plate', 'ดันแท่งหินไปบนแผ่นกด'],
  'The bridge is down. Find a way to raise it.': ['The bridge is down', 'สะพานถูกลดลง'], 'Cut the blight vines (# left)': ['Cut the vines (# left)', 'ตัดเถาวัลย์ (เหลือ #)'], 'Defeat the guardians (# left)': ['Enemies nearby: #', 'ศัตรูโดยรอบ: #'],
  'Defeat the Thorn Husk': ['The Thorn Husk stands guard', 'ซากหนามยังเฝ้าอยู่'], 'Defeat the Blight Heart': ['The Blight Heart stands guard', 'หัวใจมลทินยังเฝ้าอยู่'], 'Defeat the Mirestone Warden': ['The Mirestone Warden stands guard', 'ผู้คุมศิลาโคลนยังเฝ้าอยู่'],
  'Press E to trade with Oren': ['Speak with Oren', 'คุยกับโอเรน'], 'Press E to drink from the old well': ['Drink from the well', 'ดื่มน้ำจากบ่อ'], 'Press E to return to the forest': ['Leave', 'ออกไป'],
  'Press E to take the Heart Seed': ['Take the Heart Seed', 'หยิบเมล็ดหัวใจ'], 'Press E to return to the shrine': ['Leave', 'ออกไป'],
  'Press E to take in the view from Thornspire Cliff': ['Survey the land', 'กวาดตามองแผ่นดิน'], 'Press E to take in the view from Riverbend Bluff': ['Survey the land', 'กวาดตามองแผ่นดิน'], 'Press E to take in the view from Old Plaza Steps': ['Survey the land', 'กวาดตามองแผ่นดิน'], 'Press E to take in the view from Mirrormere Landing': ['Survey the land', 'กวาดตามองแผ่นดิน'],
  'Press E to pick up the Old Radio': ['Pick up the radio', 'หยิบวิทยุ'], 'Press E to pick up the Tin Robot': ['Pick up the tin robot', 'หยิบหุ่นสังกะสี'], 'Press E to pick up the Faded Photo': ['Pick up the photograph', 'หยิบรูปถ่าย'],
  "Press E to examine Elder Bramble's journal": ['Read the journal', 'อ่านบันทึก'], 'Press E to examine the note nailed to the well': ['Read the note', 'อ่านข้อความ'], "Press E to examine Pip's chalk drawings": ['Look at the drawings', 'ดูภาพวาดชอล์ก'], 'Press E to examine the weathered signpost': ['Read the signpost', 'อ่านป้าย'],
  'No Blight here. Trade shards with Oren, or drink from the old well to heal': ['The Blight passed this place by', 'มลทินไม่ได้ย่างกรายเข้ามาที่นี่'],
  'Read what the villagers left behind (#/#)': ['What the villagers left behind #/#', 'สิ่งที่ชาวบ้านทิ้งไว้ #/#'], 'Rest as long as you like. The portal leads back out': ['Rest here as long as you like', 'พักได้นานเท่าที่ต้องการ'],
  'The hollow is quiet. Return to the shrine.': ['The hollow is quiet', 'โพรงเงียบสงัดแล้ว'], 'Find the Heart Seed deep in the hollow': ['Find the Heart Seed', 'ตามหาเมล็ดหัวใจ'],
  // scenes
  'The Verdant Reach, three hundred years on.': ['The Verdant Reach, three hundred years on.', 'แดนเวอร์แดนต์ สามร้อยปีให้หลัง'], 'Three dark beacons. One seed.': ['Three dark beacons. One seed.', 'ประภาคารมืดสามแห่ง กับเมล็ดพันธุ์หนึ่งเมล็ด'],
  'In the grey wood, something green.': ['In the grey wood, something green.', 'กลางป่าสีเทา มีสีเขียวผลิขึ้นมา'], 'The heights remember the light.': ['The heights remember the light.', 'ยอดผายังจำแสงนั้นได้'], 'The river runs toward it.': ['The river runs toward it.', 'สายน้ำไหลเข้าหาแสง'],
  'The water remembers.': ['The water remembers.', 'สายน้ำยังจำได้'], 'The Blight lets go.': ['The Blight lets go.', 'มลทินคลายมือ'], 'And the Reach draws breath.': ['And the Reach draws breath.', 'แล้วแผ่นดินก็หายใจอีกครั้ง'],
  // announcements
  'Awaken the # Ancient Beacons': ['Light the three beacons', 'จุดประภาคารทั้งสาม'], 'Beacon awakened #/#': ['Beacon lit  #/#', 'จุดประภาคารแล้ว  #/#'],
  'The barrier falls... the Blight Core awakens!': ['The Blight Core wakes', 'แก่นมลทินตื่นขึ้น'], 'The Ancient Tree awakens!': ['The Ancient Tree wakes', 'ต้นไม้โบราณตื่นขึ้น'],
  'The vines are gone!': ['The way is clear', 'ทางเปิดแล้ว'], 'Camp cleared': ['Camp cleared', 'กวาดล้างค่ายแล้ว'],
  'Thorns deflect your blade! Strike its back, or wait for it to miss.': ['Its front is armoured. Strike from behind.', 'ด้านหน้าหุ้มเกราะ จงโจมตีจากด้านหลัง'],
  'Thorn Husk falls!': ['Thorn Husk defeated', 'ปราบซากหนามแล้ว'], 'Blight Heart falls!': ['Blight Heart defeated', 'ปราบหัวใจมลทินแล้ว'], 'Mirestone Warden falls!': ['Mirestone Warden defeated', 'ปราบผู้คุมศิลาโคลนแล้ว'],
  'The Husk tears free of its roots!': ['It tears loose from its roots', 'มันฉีกตัวเองออกจากราก'], 'The Blight Heart roars... roots stir beneath you!': ['Roots stir beneath you', 'รากไม้ขยับอยู่ใต้เท้า'], 'The Heart blazes! Jump the blight waves!': ['Jump the shockwaves', 'กระโดดข้ามคลื่นกระแทก'], 'The Warden rages! Two boulders at once!': ['The Warden is enraged', 'ผู้คุมเดือดดาล'],
  'Blight Nest destroyed (#/#)': ['Nest destroyed  #/#', 'ทำลายรังแล้ว  #/#'], 'The last nest bursts... the thorns around the Sunstone wither!': ['The thorns around the Sunstone wither', 'หนามรอบศิลาตะวันเหี่ยวเฉา'],
  'Glimmerbuds, go!': ['', ''], 'Glimmerbuds follow you! Hits fill Bloom: press Q': ['Glimmerbuds have joined you', 'ภูตหน่อไม้ร่วมเดินทางแล้ว'],
  'Seedstone awakened! Travel here from the map (M)': ['Seedstone attuned', 'ผูกศิลาเมล็ดแล้ว'], 'The lands below are marked on your map (M)': ['Map updated', 'ปรับปรุงแผนที่แล้ว'],
  'Memories of the old world restored! The town blooms': ['The old town remembers', 'เมืองเก่าจดจำได้อีกครั้ง'], 'Memory found (#/#)': ['Memory  #/#', 'ความทรงจำ  #/#'], 'Sunstone found! Max HP up': ['Maximum health increased', 'พลังชีวิตสูงสุดเพิ่มขึ้น'],
  'Tide Bell rung (#/#)': ['Tide Bell  #/#', 'ระฆังน้ำขึ้น  #/#'], 'The Heart of the Mere awakens! Max HP up': ['The Heart of the Mere wakes', 'หัวใจแห่งเมียร์ตื่นขึ้น'],
  'Parry!': ['', ''], 'Parry! Thorn Husk reels!': ['', ''], 'Parry! Blight Heart reels!': ['', ''], 'Parry! Mirestone Warden reels!': ['', ''],
  'The blight smoke is too thick to pass... Awaken the Ancient Beacons first.': ['The smoke will not part while the beacons are dark', 'ควันไม่ยอมเปิดทาง ตราบที่ประภาคารยังมืด'], 'A bridge rises across the river!': ['The bridge rises', 'สะพานยกตัวขึ้น'],
  'The spring still runs clean. You are restored': ['Health restored', 'พลังชีวิตฟื้นคืน'],
  // floating notes
  Block: ['Block', 'ป้องกัน'], Deflected: ['Deflected', 'ปัดออก'], Resisted: ['Resisted', 'ต้านทาน'], 'No tonics': ['No tonics', 'ไม่มียา'], 'Already full': ['Health full', 'พลังเต็มแล้ว'], 'Bloom not full': ['Not ready', 'ยังไม่พร้อม'], 'Judgment #%': ['#%', '#%'], '+# shard': ['+#', '+#'], '+# shards': ['+#', '+#'], '+# tonic': ['+# tonic', 'ยา +#'], 'Full HP': ['Restored', 'ฟื้นเต็ม'],
  // ending
  'The shrine blooms again!': ['The light returns', 'แสงหวนคืน'], 'The Blight prevails...': ['Wren has fallen', 'เร็นล้มลงแล้ว'], 'Your hearts ran out. The shrine still needs you.': ['The beacons are still dark.', 'ประภาคารยังคงมืดอยู่'], 'The Ancient Tree is alive. Time: #:#': ['The Ancient Tree lives.', 'ต้นไม้โบราณมีชีวิตอีกครั้ง'],
  // map
  'Dormant Seedstone': ['Dormant Seedstone', 'ศิลาเมล็ดที่หลับใหล'], 'Reach it on foot to awaken it.': ['Reach it on foot to attune it.', 'ต้องเดินไปถึงเพื่อผูกศิลา'], Seedstone: ['Seedstone', 'ศิลาเมล็ด'], 'Awakened. You can travel here.': ['Attuned. You may travel here.', 'ผูกแล้ว เดินทางมาที่นี่ได้'],
  'Ancient Beacon': ['Ancient Beacon', 'ประภาคารโบราณ'], 'Still smothered by the Blight. Awaken all three to open the way to the Ancient Tree.': ['Dark. All three must burn to open the way to the Ancient Tree.', 'ยังมืดอยู่ ต้องจุดให้ครบสามแห่งจึงจะเปิดทางสู่ต้นไม้โบราณ'], 'Awakened. Its light holds the Blight back.': ['Lit. It holds the Blight back.', 'จุดแล้ว แสงของมันต้านมลทินไว้'],
  'A cave under the roots. Something glows deep inside.': ['A cave beneath the roots. Something glows far down.', 'ถ้ำใต้รากไม้ มีบางอย่างเรืองแสงอยู่ลึกลงไป'], 'A portal to a hidden village where nothing hunts. Oren trades here, and the well heals.': ['A portal to a hidden village. A druid trades there, and the well mends wounds.', 'ประตูวาร์ปสู่หมู่บ้านลับ มีดรูอิดค้าขาย และบ่อน้ำรักษาแผล'],
  Viewpoint: ['Viewpoint', 'จุดชมวิว'], 'Take in the view to reveal the lands around it.': ['Survey from here to fill in the map.', 'มองจากที่นี่เพื่อเติมแผนที่'], 'You have taken in this view.': ['Surveyed.', 'สำรวจแล้ว'],
  Sunstone: ['Sunstone', 'ศิลาตะวัน'], 'Sealed behind black thorns until every Blight Nest is gone.': ['Sealed by thorns while any nest stands.', 'ถูกหนามปิดผนึก ตราบที่ยังมีรังเหลืออยู่'], 'Blight Nest': ['Blight Nest', 'รังมลทิน'], 'Breeds slimes. Destroy it.': ['It breeds. Destroy it.', 'มันแพร่พันธุ์ได้ จงทำลายทิ้ง'],
  'Lost Memory': ['Lost Memory', 'ความทรงจำที่หายไป'], 'A keepsake of the world before.': ['A keepsake of the world before.', 'ของที่ระลึกจากโลกใบก่อน'], 'Tide Bell': ['Tide Bell', 'ระฆังน้ำขึ้น'], 'Ring all three to wake the Heart of the Mere.': ['Ring all three to wake the Heart of the Mere.', 'ลั่นให้ครบสามใบเพื่อปลุกหัวใจแห่งเมียร์'],
  'Blight Camp': ['Blight Camp', 'ค่ายมลทิน'], 'Clear it out to unlock its chest.': ['Its chest opens once the camp is cleared.', 'หีบจะเปิดเมื่อกวาดล้างค่ายได้'], 'The heart of the Blight.': ['The source of the Blight.', 'ต้นกำเนิดของมลทิน'],
  'Step back out into the open world to travel.': ['You cannot travel from here.', 'เดินทางจากที่นี่ไม่ได้'], Travel: ['Travel', 'เดินทาง'], Visited: ['Visited', 'เคยไปแล้ว'], 'Not visited': ['Unvisited', 'ยังไม่เคยไป'], Trader: ['Trader', 'พ่อค้า'], Cave: ['Cave', 'ถ้ำ'],
  // trade
  'Honeyroot Tonic': ['Honeyroot Tonic', 'ยารากน้ำผึ้ง'], 'Restores # hearts. Carry up to # and drink with T.': ['Restores 200 health. Carry up to three.', 'ฟื้นพลังชีวิต 200 พกได้สามขวด'], 'Bloom Ember': ['Bloom Ember', 'ถ่านบุปผา'], 'Fills Verdant Judgment at once.': ['Readies Verdant Judgment at once.', 'เติมท่าไม้ตายจนพร้อมใช้ทันที'],
  "Wanderer's Sketch": ["Wanderer's Sketch", 'ภาพร่างนักเดินทาง'], 'Wakes every Seedstone, so you can travel anywhere.': ['Attunes every Seedstone.', 'ผูกศิลาเมล็ดทุกแห่ง'], 'Windleaf Boots': ['Windleaf Boots', 'รองเท้าใบลม'], 'Walk and run #% faster.': ['Move #% faster.', 'เคลื่อนที่เร็วขึ้น #%'],
  'Heartwood Charm': ['Heartwood Charm', 'เครื่องรางแก่นไม้'], 'One more heart, for good.': ['Maximum health +100.', 'พลังชีวิตสูงสุด +100'], 'Sunlit Whetstone': ['Sunlit Whetstone', 'หินลับแสงตะวัน'], 'Every blow lands half again as hard.': ['Attack +50%.', 'พลังโจมตี +50%'],
  Yours: ['Owned', 'มีแล้ว'], 'Bag full': ['Full', 'เต็ม'], 'Need # more': ['# short', 'ขาดอีก #'],
  'Bitter going down, sweet after.': ['"Bitter going down. Better than bleeding."', '"ขมหน่อย แต่ดีกว่าเลือดไหล"'], 'Careful. It wants to be used.': ['"Careful. It wants to be used."', '"ระวังด้วย มันอยากถูกใช้"'], 'I walked every line of it myself.': ['"I walked every line of it myself."', '"ทุกเส้นในนี้ ข้าเดินมาเองทั้งนั้น"'], 'They belonged to no one slow.': ['"The last owner was never caught."', '"เจ้าของคนก่อนไม่เคยถูกจับได้"'], 'It will beat along with yours.': ['"Keep it close to the skin."', '"เก็บไว้แนบตัว"'], 'Now let the Blight feel the sun.': ['"Mind your own fingers."', '"ระวังนิ้วตัวเองด้วย"'],
  'Shards of the Blight? I can turn those into something kinder.': ['"You carry shards. I can use those."', '"เจ้ามีเศษผลึกติดมา ข้าใช้ได้"'], 'Fell the Blight and bring me the shards it leaves behind.': ['"Bring me the shards they leave when they die. Then we trade."', '"เอาเศษผลึกที่พวกมันทิ้งไว้ตอนตายมา แล้วค่อยแลกกัน"'],
  // memories, notes and voices
  'Old Radio (#/#)': ['Radio  #/#', 'วิทยุ  #/#'], 'Tin Robot (#/#)': ['Tin Robot  #/#', 'หุ่นสังกะสี  #/#'], 'Faded Photo (#/#)': ['Photograph  #/#', 'รูปถ่าย  #/#'],
  'A cracked radio. A voice still loops, thin and far: "...the green belt is failing... stay indoors..."': ['A voice still loops through the static. "...the green belt is failing. Stay indoors. Stay..."', 'เสียงหนึ่งยังวนอยู่ในคลื่นซ่า "...แนวป่ากันชนกำลังล่ม อยู่ในบ้านไว้ อยู่..."'],
  "A child's wind-up robot. Someone scratched a name on its back and a little tree beside it.": ['A wind-up toy. A name is scratched on its back, and beside it, a tree.', 'ของเล่นไขลาน มีชื่อสลักไว้ที่หลัง ข้างกันเป็นรูปต้นไม้'],
  'A photo of a crowded street lined with young trees. On the back: "Planting day. Every street, every year."': ['A crowded street, saplings down both sides. On the back: "Planting day. Every street, every year."', 'ถนนที่ผู้คนแน่นขนัด ต้นกล้าเรียงสองฝั่ง ด้านหลังเขียนว่า "วันปลูกต้นไม้ ทุกถนน ทุกปี"'],
  'A warm stone from the old world. The people here built towers of grey stone and iron carts... and the Blight grew from what they left behind.': ['Warm to the touch. They raised towers of grey stone and drove carts of iron. The Blight grew out of what they threw away.', 'ยังอุ่นเมื่อสัมผัส พวกเขาสร้างหอหินสีเทา ขับเกวียนเหล็ก และมลทินก็งอกขึ้นจากสิ่งที่พวกเขาทิ้ง'],
  'Voice in the water': ['A voice in the water', 'เสียงในสายน้ำ'], 'You woke us gently. Take our pearl, and go with the tide. The water will remember your name long after the Blight forgets its own.': ['We let the water in so the Blight could not follow. Three hundred years, and you are the first to ring for us. Take the pearl.', 'เราปล่อยน้ำเข้ามาเพื่อไม่ให้มลทินตามมาได้ สามร้อยปีแล้ว เจ้าคือคนแรกที่ลั่นระฆังให้เรา รับไข่มุกนี้ไป'],
  "Elder Bramble's journal": ["Elder Bramble's journal", 'บันทึกของผู้เฒ่าแบรมเบิล'], 'A note nailed to the well': ['Nailed to the well', 'ข้อความตอกไว้ที่บ่อ'], "Pip's chalk drawings": ['Chalk on a wall', 'ภาพชอล์กบนกำแพง'], 'A weathered signpost': ['Signpost', 'ป้ายบอกทาง'],
  "Elder Bramble's journal: 'The Blight crept in from the old shrine. Only the three Ancient Beacons can push it back.'": ['"It came down from the shrine. Only the three beacons ever held it, and we let them go out."', '"มันลงมาจากศาลเจ้า มีแต่ประภาคารทั้งสามที่เคยต้านมันได้ แล้วเราก็ปล่อยให้ไฟดับ"'],
  "'The north beacon is guarded by a Thorn Husk. Its front is all thorns. Strike its back.'": ['"The sentry in the north was Aldous once. His armour is all in front. He never did watch his back."', '"ยามทางเหนือเคยเป็นอัลดัส เกราะของเขาอยู่ด้านหน้าทั้งหมด เขาไม่เคยระวังหลังเลย"'],
  "'Raise your shield the very moment a blow lands and you will parry. Even the Husk reels from that.'": ['"Raise the shield as the blow lands, not before. Even a giant will stagger."', '"ยกโล่ตอนที่ถูกฟาด ไม่ใช่ก่อนหน้านั้น แม้แต่ยักษ์ก็เสียหลัก"'],
  "'Under the waking clearing lies a hollow full of light. Some say a Heart Seed grows there.'": ['"There is a hollow beneath the southern glade. Something in it still gives light."', '"มีโพรงอยู่ใต้ลานทางใต้ บางอย่างในนั้นยังส่องแสงอยู่"'],
  "'When all three beacons sing, the Blight Core will wake at the Ancient Tree. We cannot wait for that day. We leave at dawn.'": ['"Light all three and the thing in the Tree will wake. We are too old for that. We leave at dawn."', '"จุดครบสามแห่งเมื่อไร สิ่งที่อยู่ในต้นไม้จะตื่น เราแก่เกินกว่าจะรับมือ เราจะไปตอนรุ่งสาง"'],
  "'The deep spring still runs clean. Drink, whoever finds this.' (signed: Miri)": ['"The deep spring is still clean. Drink, whoever you are." Miri', '"ตาน้ำลึกยังสะอาดอยู่ ดื่มเถิด ไม่ว่าเจ้าเป็นใคร" มิริ'],
  "'Since the Blight came, the birds stopped singing. We are going where they went.'": ['"The birds left first. We should have followed them."', '"นกไปก่อนใคร เราน่าจะตามพวกมันไป"'],
  "'Mind the river east of the shrine. Push the stone block onto the glowing plate to raise the bridge.'": ['"The east bridge answers to weight. There is a block beside the plate."', '"สะพานตะวันออกทำงานด้วยน้ำหนัก มีแท่งหินอยู่ใกล้แผ่นกด"'],
  "Chalk on a broken wall: a little knight spinning a sword. Underneath, in big letters: 'CLICK THREE TIMES!'": ['A knight, drawn three times over: one cut, two cuts, and a leap.', 'ภาพอัศวินวาดซ้ำสามครั้ง ฟันหนึ่ง ฟันสอง แล้วกระโดด'],
  "A purple heart with legs, drawn over the west woods. 'big heart thing lives here'": ['A heart with legs, drawn over the western wood. The chalk is pressed hard enough to break.', 'รูปหัวใจมีขา วาดทับป่าฝั่งตะวันตก กดแรงจนชอล์กหัก'],
  "A stick figure tumbling head over heels. 'press C to roll!! i practise all day'. The rain has washed half of it away.": ['A figure rolling under a swung club. Rain has taken the rest.', 'ภาพคนกลิ้งหลบใต้กระบอง ฝนชะส่วนที่เหลือไปแล้ว'],
  "'Mossbrook. The roots of the Ancient Tree guard us.' Someone has scratched out the last three words.": ['"Mossbrook. The roots of the Ancient Tree guard us." The last two words are scratched out.', '"มอสบรูค รากของต้นไม้โบราณคุ้มครองเรา" สองคำสุดท้ายถูกขูดทิ้ง'],
  "Carved below, in a smaller hand: 'Pink seeds in the forest will mend you. The Blight hates them.'": ['Below, in a smaller hand: "The red seeds close wounds."', 'ด้านล่าง ลายมือเล็กกว่า "เมล็ดสีแดงช่วยสมานแผล"'],
  'The Blight calls its children home...': ['It is calling them home.', 'มันกำลังเรียกพวกพ้องกลับมา'], '...and they become one.': ['', ''], 'THE BLIGHT CORE': ['', ''], 'SPACE  skip': ['Space: skip', 'Space: ข้าม'],
  // menus and settings
  'New Game': ['New Game', 'เริ่มเกมใหม่'], Settings: ['Settings', 'ตั้งค่า'], Controls: ['Controls', 'การควบคุม'], Resume: ['Resume', 'เล่นต่อ'], Restart: ['Restart', 'เริ่มใหม่'], 'Quit to title': ['Quit to title', 'กลับหน้าแรก'], Paused: ['Paused', 'หยุดพัก'], Back: ['Back', 'ย้อนกลับ'], 'Play again': ['Play again', 'เล่นอีกครั้ง'], 'Reset to defaults': ['Reset to defaults', 'คืนค่าเริ่มต้น'],
  Graphics: ['Graphics', 'กราฟิก'], Sound: ['Sound', 'เสียง'], Gameplay: ['Gameplay', 'การเล่น'], 'Language and display': ['Language and display', 'ภาษาและการแสดงผล'],
  Quality: ['Quality', 'คุณภาพ'], Low: ['Low', 'ต่ำ'], Medium: ['Medium', 'กลาง'], High: ['High', 'สูง'], 'Render scale': ['Render scale', 'ความละเอียดภาพ'], 'Adaptive resolution': ['Adaptive resolution', 'ปรับความละเอียดอัตโนมัติ'], 'Grass density': ['Grass density', 'ความหนาแน่นของหญ้า'], Shadows: ['Shadows', 'เงา'], Bloom: ['Bloom', 'แสงฟุ้ง'], On: ['On', 'เปิด'], Off: ['Off', 'ปิด'],
  'Master volume': ['Master volume', 'เสียงหลัก'], Music: ['Music', 'ดนตรี'], Effects: ['Effects', 'เสียงประกอบ'], 'Mouse sensitivity': ['Mouse sensitivity', 'ความไวเมาส์'], 'Invert vertical look': ['Invert vertical look', 'กลับแกนตั้ง'], 'Camera shake': ['Camera shake', 'กล้องสั่น'], 'Auto target': ['Auto target and lunge', 'หาเป้าและพุ่งเข้าฟันอัตโนมัติ'], 'Lock onto a foe (flick to switch)': ['Lock onto a foe (flick the mouse to switch)', 'ล็อกเป้า (สะบัดเมาส์เพื่อเปลี่ยนตัว)'], Tutorial: ['Tutorial', 'บทสอนเล่น'],
  Language: ['Language', 'ภาษา'], 'Frame rate counter': ['Frame rate counter', 'แสดงเฟรมเรต'], 'Damage numbers': ['Damage numbers', 'ตัวเลขความเสียหาย'], Fullscreen: ['Fullscreen', 'เต็มจอ'],
  Move: ['Move', 'เคลื่อนที่'], Run: ['Run', 'วิ่ง'], Look: ['Look', 'มองรอบตัว'], Jump: ['Jump', 'กระโดด'], Attack: ['Attack, three-hit combo', 'โจมตี คอมโบสามจังหวะ'], Guard: ['Guard, parry on impact', 'ป้องกัน ยกพอดีจังหวะเพื่อปัดสวน'], Roll: ['Roll, hold S to roll back', 'กลิ้งหลบ กด S ค้างเพื่อถอยหลัง'], 'Crescent Wave': ['Crescent Wave: tap, or hold for three', 'คลื่นจันทร์เสี้ยว: แตะ หรือกดค้างเพื่อปล่อยสามสาย'], 'Verdant Judgment': ['Verdant Judgment', 'พิพากษาพงไพร'], Ultimate: ['Verdant Judgment, when charged', 'พิพากษาพงไพร เมื่อเกจเต็ม'], Glimmerbuds: ['Send Glimmerbuds, when charged', 'สั่งภูตหน่อไม้ เมื่อเกจเต็ม'], Interact: ['Interact', 'โต้ตอบ'], 'Drink tonic': ['Drink tonic', 'ดื่มยา'], Map: ['Map', 'แผนที่'], Pause: ['Pause', 'หยุดพัก'], Mouse: ['Mouse', 'เมาส์'], 'Left click': ['Left click', 'คลิกซ้าย'], 'Right click': ['Right click', 'คลิกขวา'],
  'World restored': ['Restored', 'ฟื้นคืน'], 'Druid trader': ['Druid', 'ดรูอิด'], Shards: ['Shards', 'เศษผลึก'], 'WASD select   E trade': ['WASD select   E trade', 'WASD เลือก   E แลก'], Trade: ['Trade', 'แลก'], Leave: ['Leave', 'ออก'], Skip: ['Skip', 'ข้าม'], 'World map': ['World map', 'แผนที่โลก'], Places: ['Places', 'สถานที่'], Close: ['Close', 'ปิด'], 'Village portal': ['Village portal', 'ประตูหมู่บ้าน'], Loading: ['Loading', 'กำลังโหลด'], Continue: ['Continue', 'ต่อไป'],
  // tutorial
  'Lock onto a foe': ['Lock onto a foe', 'ล็อกเป้าศัตรู'], 'Look around': ['Look around', 'มองไปรอบ ๆ'], 'Move with W A S D': ['Walk', 'เดิน'], 'Hold Shift to run': ['Run', 'วิ่ง'], 'Jump (Space)': ['Jump', 'กระโดด'], 'Roll clear of danger': ['Roll clear', 'กลิ้งหลบ'], 'Strike three times in a row': ['Strike three times', 'ฟันต่อเนื่องสามครั้ง'], 'Throw a Crescent Wave': ['Throw a Crescent Wave', 'ปล่อยคลื่นจันทร์เสี้ยว'], 'Raise your shield': ['Raise your shield', 'ยกโล่'], 'Open the map': ['Open the map', 'เปิดแผนที่'], 'Skip tutorial': ['Skip tutorial', 'ข้ามบทสอน'], 'Red ground is about to be struck. Leave it.': ['Red ground is about to be struck.', 'พื้นสีแดงคือจุดที่กำลังจะถูกโจมตี'],
};

const cache = new Map<string, string>();
/** Adds a module's own entries. */
export function addText(more: Record<string, [string, string]>) { Object.assign(D, more); cache.clear(); }
/** The line as shown in the current language. */
export function tr(s: string): string {
  if (!s) return s;
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  const nums: string[] = [];
  const e = D[s] ?? D[s.replace(/\d+/g, (n) => { nums.push(n); return '#'; })];
  let i = 0;
  const out = e ? (lang === 'th' ? e[1] : e[0]).replace(/#/g, () => nums[i++] ?? '') : s;
  if (cache.size > 900) cache.clear();
  cache.set(s, out);
  return out;
}

const listeners: (() => void)[] = [];
export const onLang = (f: () => void) => { listeners.push(f); };
/** Switches language and redraws every element marked data-t. */
export function setLang(l: Lang) {
  lang = l; cache.clear();
  document.documentElement.lang = l;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = tr(el.dataset.t!);
  for (const f of listeners) f();
}
