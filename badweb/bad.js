(() => {
  'use strict';

  const LEVELS = new Set(['BG', 'N', 'S-', 'S', 'S+', 'P-', 'P+']);
  const LEVEL_ORDER = ['BG', 'N', 'S-', 'S', 'S+', 'P-', 'P+'];
  let currentUser = null;
  let organizerRequestStatus = 'none';
  let sessions = [];
  let currentFilter = 'ทั้งหมด';
  let activeSessionId = '';
  let activeCheckinSessionId = '';
  let activeProfileSessionId = '';
  let activeProfileQueueSessionId = '';
  let toastTimer = 0;
  let liveRefreshTimer = 0;
  let liveRefreshInProgress = false;
  let language = localStorage.getItem('smash-language') === 'en' ? 'en' : 'th';
  const textSources = new WeakMap();
  const attributeSources = new WeakMap();
  const rawTextNodes = new WeakSet();

  const ENGLISH = {
    'เมนูหลัก': 'Main menu', 'หาก๊วน': 'Find a game', 'เช็คอิน': 'Check in', 'โปรไฟล์': 'Profile',
    'สร้างนัดตี': 'Create a game', 'สร้างก๊วน': 'Create a game', 'หน้าผู้จัด': 'Organizer desk', 'วิธีใช้งาน': 'How it works',
    'เข้าสู่ระบบ': 'Log in', 'ดูก๊วน': 'Browse games', 'เปิดก๊วน': 'Create a game', 'BADMINTON COMMUNITY · PLAY HARD, HAVE FUN': 'BADMINTON COMMUNITY · PLAY HARD, HAVE FUN',
    'ข้อมูลบัญชีและกิจกรรมบันทึกบนเซิร์ฟเวอร์': 'Your account and games are saved securely on the server',
    'โปรไฟล์และสถิติบันทึกบนเซิร์ฟเวอร์': 'Your profile and stats are saved on the server',
    'ใช้บัญชีเฉพาะของคุณเพื่อเข้าร่วมก๊วน': 'Use your own account to join a game',
    'เลือกทางเข้า': 'CHOOSE YOUR SIDE', 'แล้วไปลงสนาม': 'THEN HIT THE COURT',
    'เข้ามาหาก๊วน เช็คอิน หรือดูแลสนามของคุณ เลือกประเภทการใช้งานด้านล่าง': 'Find a game, check in, or manage your courts. Choose how you want to play.',
    'เลือกประเภทผู้ใช้': 'Choose account type', 'สำหรับผู้เล่น': 'For players', 'สร้างบัญชีของตัวเอง แล้วใช้บัญชีนั้นลงชื่อและเช็คอินทุกครั้ง': 'Create your own account to join games and check in.',
    'สร้างบัญชี': 'Create account', 'ชื่อบัญชี (ห้ามซ้ำ)': 'Username (must be unique)', 'ชื่อที่คนอื่นเห็น (ห้ามซ้ำ)': 'Display name (must be unique)',
    'ชื่อเล่นเฉพาะของคุณ': 'Choose a display name', 'รหัสผ่าน (อย่างน้อย 10 ตัว)': 'Password (at least 10 characters)', 'ระดับมือปัจจุบัน': 'Your playing level',
    'สร้างบัญชีผู้เล่น': 'Create player account', 'ชื่อบัญชี': 'Username', 'รหัสผ่าน': 'Password', 'เข้าสู่ระบบผู้เล่น': 'Log in as player',
    'สำหรับผู้จัด': 'For organizers', 'เข้าสู่ระบบบัญชีผู้จัดที่ผู้ดูแลระบบอนุมัติแล้ว': 'Log in with an organizer account approved by an administrator.',
    'ชื่อบัญชีผู้จัด': 'Organizer username', 'เข้าสู่ระบบผู้จัด': 'Log in as organizer', 'บัญชีผู้จัดสร้างหรืออนุมัติโดยผู้ดูแลเท่านั้น': 'Organizer accounts are created or approved by an administrator.',
    'อยากเป็นผู้จัด? ส่งคำขอในเว็บได้เลย': 'Want to become an organizer? Apply right here.',
    'สร้างบัญชีผู้เล่น หรือเข้าสู่ระบบด้วยบัญชีเดิม': 'Create a player account or sign in with your existing one.',
    'เปิดเมนูโปรไฟล์ แล้วกดส่งคำขอเป็นผู้จัด': 'Open Profile and send an organizer access request.',
    'รอผู้ดูแลตรวจสอบ เมื่ออนุมัติแล้ว ให้เข้าสู่ระบบผู้จัดด้วยบัญชีเดิม': 'Wait for admin review. Once approved, log in as an organizer with the same account.',
    'ไม่ต้องสร้างบัญชีใหม่หรือส่งรหัสผ่านให้ใคร': 'No need to create another account or share your password.',
    'สมัครบัญชีผู้เล่น ↗': 'Create a player account ↗',
    'ขอสิทธิ์ผู้จัด': 'Request organizer access',
    'ส่งคำขอให้ผู้ดูแลตรวจสอบ คำขอผูกกับบัญชีนี้และไม่ต้องกรอกรหัสผ่าน': 'Send your request for admin review. It is linked to this account; no password is needed.',
    'ส่งคำขอเป็นผู้จัด': 'Request organizer access',
    'ยังไม่ได้ส่งคำขอ กดปุ่มเพื่อส่งให้ผู้ดูแลตรวจสอบ': 'No request sent yet. Submit one for admin review.',
    'ส่งคำขอแล้ว รอผู้ดูแลตรวจสอบ': 'Request submitted. Waiting for admin review.',
    'บัญชีนี้ได้รับสิทธิ์ผู้จัดแล้ว สามารถเข้าสู่ระบบผู้จัดได้': 'This account is now an organizer. You can log in as an organizer.',
    'ส่งคำขอเป็นผู้จัดแล้ว': 'Organizer access request submitted.',
    'บัญชีนี้ได้รับสิทธิ์ผู้จัดแล้ว': 'This account already has organizer access.',
    'บัญชีของคุณ': 'Your account', 'ชื่อบัญชีและชื่อแสดงต้องไม่ซ้ำกัน รหัสผ่านถูกแฮชบนเซิร์ฟเวอร์และไม่เก็บในเบราว์เซอร์ ไม่ต้องใช้ชื่อจริงหรือข้อมูลติดต่อ บัญชีช่วยแยกผู้ใช้งานในแอป แต่ระบบนี้ยังไม่ได้ยืนยันตัวบุคคลในชีวิตจริง': 'Your username and display name must be unique. Passwords are securely hashed on the server and never stored in your browser. You do not need to use your real name or contact details. Accounts distinguish app users but do not verify real-world identity.',
    'ก๊วนกำลังหาคน': 'GAMES LOOKING FOR PLAYERS', 'มาแจม': 'JOIN THE RALLY', 'เลือกเกมที่เข้ากับระดับและเวลาของคุณ เช็กสนามกับค่าส่วนกลางก่อนกดเข้าร่วม': 'Find a game that fits your level and schedule. Check the venue and fee before joining.',
    'กรองก๊วน': 'Filter games', 'ALL GAMES': 'ALL GAMES', 'เข้าร่วมและเช็คอินด้วยบัญชีของคุณ · เช็คอินเมื่อมาถึงสนาม ·': 'Join and check in with your account · Check in when you arrive ·',
    'ไปตั้งค่าโปรไฟล์': 'Set up your profile', 'ยังไม่มีก๊วนในหมวดนี้': 'No games in this category yet', 'สร้างก๊วนใหม่ ↗': 'Create a game ↗',
    'ลงชื่อแล้ว · เช็คอินเมื่อมาถึงสนาม': 'Joined · Check in when you arrive', 'รับเชิญ': 'GUEST', 'ฝากเพิ่มชื่อเพื่อนเข้าก๊วน': 'Add a friend to this game',
    'ชื่อเพื่อน': 'Friends name', 'เพิ่มเพื่อนเข้าคิว': 'Add friend to queue', 'เพื่อนจะเข้าคิวเป็นผู้เล่นรับเชิญ และให้ผู้จัดเช็คอินเมื่อมาถึง': 'Your friend joins as a guest. The organizer can check them in when they arrive.',
    'เช็คอิน →': 'Check in →', 'เข้าร่วม ↗': 'Join ↗', 'ลงชื่อแล้ว ✓': 'Joined ✓', 'ยังไม่มีก๊วน': 'No games yet',
    'มาถึงแล้ว?': 'ARRIVED?', 'เช็คอินเลย': 'CHECK IN', 'เลือกก๊วนที่ลงชื่อไว้ แล้วแตะปุ่มเช็คอิน บัญชีที่เข้าสู่ระบบจะถูกใช้ยืนยันตัวผู้เล่น': 'Choose a game you joined and check in. Your signed-in account confirms your player identity.',
    'เลือกก๊วนที่มาถึง': 'Choose your game', 'แตะยืนยันเช็คอิน': 'Confirm check-in', 'รอผู้จัดเรียกลงสนาม': 'Wait for the organizer to assign a court',
    'ดูโปรไฟล์และระดับมือ ↗': 'View profile and level ↗', 'เช็คอินด้วยบัญชีที่เข้าสู่ระบบ ชื่อบัญชีและรหัสผ่านไม่ถูกเก็บในเบราว์เซอร์': 'Check in with your account. Your username and password are never stored in your browser.',
    'เช็คอินเข้าก๊วน': 'GAME CHECK-IN', 'เลือกก๊วน': 'Choose a game', 'เช็คอิน ↗': 'Check in ↗', 'เพิ่มชื่อเพื่อนที่ไม่มีบัญชี': 'Add a friend without an account',
    'ชื่อที่ใช้เรียกในก๊วน': 'Name to show in the game', 'เพิ่มชื่อ +': 'Add name +', 'ผู้จัดเป็นผู้เพิ่มชื่อและเช็คอินให้ ชื่อนี้จะเข้าคิวของก๊วนทันที': 'The organizer adds and checks in this guest. They join the game queue right away.',
    'ยังไม่มีชื่อในก๊วน?': 'Not in a game yet?', 'ไปลงชื่อเข้าร่วมก่อน →': 'Join a game first →', 'มาถึงแล้ว': 'ARRIVED', 'เช็คอินเลย': 'CHECK IN NOW',
    'เปิดคอร์ท': 'OPEN A COURT', 'เรียกเพื่อน': 'CALL YOUR CREW', 'มีเวลาว่างกับสนามในใจแล้ว? ลงรายละเอียดไว้ แล้วชวนคนที่อยากเล่นด้วยกันมาเติมทีม': 'Got a time and venue in mind? Add the details and bring your crew together.',
    'เลือกวันและเวลาที่สะดวก': 'Pick the days and time that work', 'ระบุระดับฝีมือก่อนลงเกม': 'Set the playing level', 'หารค่าสนามกันได้โปร่งใส': 'Share the court fee clearly',
    'รายละเอียดนัดตี': 'GAME DETAILS', 'ชื่อก๊วน / ธีมการเล่น': 'Game name / theme', 'เช่น ตบหลังเลิกงาน แถวพระราม 9': 'e.g. After-work rallies near Rama 9',
    'ชื่อสนามและย่าน': 'Venue and neighborhood', 'สนามแบด · เขต / ย่าน': 'Badminton court · Area', 'ระดับเกม': 'Playing level', 'จำนวนคนทั้งหมด': 'Player limit',
    'เล่นวันไหนบ้าง': 'Which days do you play?', 'เลือกได้มากกว่า 1 วัน': 'Choose more than one', 'เวลาเริ่ม': 'Start time', 'ค่าสนามโดยประมาณ / คน (บาท)': 'Estimated court fee per person (THB)',
    'เลือกวันเล่นประจำได้หลายวัน ก๊วนและรายละเอียดจะบันทึกบนเซิร์ฟเวอร์': 'Choose your regular playing days. Game details are saved on the server.', 'ลงก๊วนนี้เลย': 'Create this game',
    'โต๊ะผู้จัด': 'ORGANIZER DESK', 'คุมทุกคอร์ท': 'RUN EVERY COURT', 'ดูสถานะสนามและคิว จัดผู้เล่นลงสนามได้จากหน้านี้': 'Track court status and queues, then assign players from this page.',
    'อัปเดตคิวอัตโนมัติ': 'LIVE QUEUE UPDATES', 'เลือกก๊วนที่ต้องการจัด': 'Choose a game to manage', 'เพิ่มสนาม': 'Add a court', 'เช่น สนาม 1': 'e.g. Court 1',
    'เพิ่มสนาม +': 'Add court +', 'จัดการก๊วน': 'GAME MANAGEMENT', 'ลบก๊วนนี้': 'Delete this game', 'ใช้บัญชีผู้จัดหรือบัญชีเจ้าของก๊วนเพื่อจัดการสนามและคิว': 'Use an organizer or game owner account to manage courts and queues.',
    'สนามและเกมที่กำลังเล่น': 'COURTS & LIVE GAMES', 'คิวรอลงสนาม': 'NEXT PLAYERS', 'เรียงตามเวลาเช็คอิน': 'Ordered by check-in time',
    'เช็คอินแล้วจึงจะอยู่ในคิวจัดสนาม · ใช้ระดับมือประกอบการจัดทีม': 'Players enter the court queue after check-in · Use playing level to balance teams.',
    'รายชื่อผู้เล่นทั้งหมด': 'ALL PLAYERS', 'สวัสดี': 'Hello', 'โปรไฟล์ผู้เล่น': 'PLAYER PROFILE', 'ติดตามการเล่นและเลือกระดับฝีมือที่เหมาะกับคุณ': 'Track your games and choose the level that fits you.',
    'ระดับฝีมือ': 'Playing level', 'เกมที่ลงสนาม': 'Games played', 'เกมที่ผู้จัดกดจบเกม': 'Games completed by the organizer', 'เข้าร่วมก๊วน': 'Games joined', 'ก๊วนที่บัญชีนี้ลงชื่อ': 'Games joined by this account', 'ครั้งที่เช็คอินสำเร็จ': 'Successful check-ins',
    'ข้อมูลผู้เล่น': 'PLAYER DETAILS', 'ชื่อที่แสดง (ต้องไม่ซ้ำ)': 'Display name (must be unique)', 'ระดับฝีมือเป็นข้อมูลที่คุณเลือกเอง ไม่ใช่แรงก์ที่ระบบรับรอง': 'Your playing level is self-reported and is not verified by the system.', 'บันทึกโปรไฟล์': 'Save profile',
    'พร้อมลงคอร์ทไหม?': 'READY FOR THE COURT?', 'ลงชื่อเข้าร่วมก๊วน แล้วเช็คอินเมื่อถึงสนาม บัญชีนี้จะถูกใช้ระบุตัวผู้เล่น': 'Join a game and check in when you arrive. This account identifies you as a player.',
    'นัดง่าย เล่นสนุก': 'EASY TO ORGANIZE', 'ลงคอร์ทให้ไว': 'MORE TIME ON COURT', 'ใช้ SMASH CLUB เพื่อหาก๊วน เช็คอินเมื่อถึงสนาม แล้วรอผู้จัดจัดคิวให้': 'Find a game with SMASH CLUB, check in when you arrive, and let the organizer manage the queue.',
    'เลือกก๊วนและลงชื่อ': 'Find a game and join', 'กรองตามระดับ ดูวัน เวลา สนาม และค่าใช้จ่าย แล้วลงชื่อเข้าร่วมด้วยบัญชีของคุณ': 'Filter by level, review the schedule, venue and fee, then join with your account.',
    'เช็คอินเมื่อถึงสนาม': 'Check in when you arrive', 'เลือกก๊วนที่ลงชื่อไว้ ระบบจะเช็คอินในชื่อบัญชีที่กำลังเข้าสู่ระบบ': 'Choose the game you joined. Check-in uses your signed-in account.',
    'ผู้จัดเรียกลงคอร์ท': 'Get assigned to a court', 'ดูชื่อสนามและลำดับคิวจากผู้จัด เมื่อเกมจบ ผู้เล่นจะกลับไปต่อท้ายคิว': 'Follow your court and queue position. After a game, players return to the end of the queue.',
    'บัญชีและสิทธิ์ผู้จัด': 'ACCOUNTS & ORGANIZER ACCESS', 'บัญชีผู้เล่นใช้เข้าร่วมก๊วนและเช็คอิน ส่วนการสร้างก๊วนทำได้เฉพาะบัญชีผู้จัดที่ได้รับสิทธิ์จากผู้ดูแล ข้อมูลกิจกรรมจะบันทึกบนเซิร์ฟเวอร์': 'Player accounts join games and check in. Only organizer accounts approved by an administrator can create games. Game data is saved on the server.',
    'ผู้จัดกำลังจัดสนาม': 'Organizer is setting up courts', 'ผู้จัดกำลังยืนยันสนาม': 'Waiting for the organizer to confirm a court',
    'รอผู้เล่นครบ 4 คน': 'Waiting for 4 players', 'เช็คอินเมื่อถึงสนาม เพื่อเข้าคิวรอจัดลงคอร์ท': 'Check in when you arrive to join the court queue.',
    'เช็คอินแล้ว · รอผู้จัดเพิ่มสนาม': 'Checked in · Waiting for the organizer to add courts', 'เช็คอินแล้ว · รอผู้จัดยืนยันสนาม': 'Checked in · Waiting for the organizer to assign a court',
    'เช็คอินแล้ว': 'Checked in', 'ยังไม่เช็คอิน': 'Not checked in', 'กำลังแข่ง': 'IN PLAY', 'สนามว่าง': 'Court available', 'กำลังจัดทีม': 'Balancing teams',
    'จัดคนนี้ลงสนาม': 'Assign this player', 'จัด 4 คนลงสนาม ↗': 'Assign 4 players ↗', 'จบเกม / ปล่อยคิว': 'Finish game / release queue',
    'เช็คอินแล้ว · รอจัดลงสนาม': 'Checked in · Waiting for court assignment', 'คิวถัดไป': 'Next up', 'ไม่มีผู้เล่นเช็คอินรอคิว': 'No checked-in players waiting',
    'ไปหน้าหาก๊วน ↗': 'Find a game ↗', 'ไปหน้าเช็คอิน ↗': 'Go to check-in ↗', 'ไปหน้าผู้จัด ↗': 'Go to organizer desk ↗',
    'ผู้ลงชื่อ': 'Players joined', 'จัดลงสนามแล้ว': 'Assigned to courts', 'รอคิว': 'Waiting', 'จบเกมแล้ว': 'Games finished',
    'เลือกก๊วนก่อนเพิ่มสนาม': 'Choose a game before adding a court', 'ชื่อสนามต้องมีอย่างน้อย 2 ตัวอักษร': 'Court name must be at least 2 characters',
    'เพิ่มสนามแล้ว': 'Court added', 'จัดผู้เล่นลงสนามแล้ว': 'Player assigned to court', 'จัดคิวลงสนามแล้ว': 'Players assigned to court',
    'จบเกมแล้ว ผู้เล่นกลับไปต่อท้ายคิว': 'Game finished. Players are back at the end of the queue.',
    'เลือกวันเล่นอย่างน้อย 1 วัน': 'Choose at least one playing day', 'บันทึกโปรไฟล์แล้ว': 'Profile saved',
    'เช็คอินสำเร็จ ผู้จัดจะเห็นชื่อคุณในคิว': 'Checked in. The organizer can now see you in the queue.',
    'เลือกก๊วนก่อนเพิ่มชื่อเพื่อน': 'Choose a game before adding a friend', 'กรอกชื่อเพื่อนก่อน': 'Enter your friend’s name first',
    'เพิ่มชื่อเพื่อนแล้ว': 'Friend added', 'เข้าร่วมก๊วนแล้ว เมื่อถึงสนามอย่าลืมเช็คอิน': 'You joined the game. Remember to check in when you arrive.',
    'คุณไม่มีสิทธิ์ลบก๊วนนี้': 'You do not have permission to delete this game', 'ตรวจชื่อที่แสดงและระดับมืออีกครั้ง': 'Check your display name and playing level',
    'บันทึกโปรไฟล์แล้ว': 'Profile saved', 'เลือกก๊วนที่คุณเป็นผู้จัด หรือเข้าสู่ระบบบัญชีผู้จัด': 'Choose a game you organize, or log in with an organizer account.',
    'ยังไม่มีก๊วน สร้างก๊วนแรกเพื่อเริ่มจัดสนาม': 'No games yet. Create your first game to get started.',
    'เพิ่มสนามทางแถบด้านซ้ายเพื่อเริ่มจัดผู้เล่น': 'Add a court above to start assigning players.',
    'ไม่มีผู้เล่นเช็คอินรอคิว': 'No checked-in players waiting', 'ทุกสนามกำลังแข่ง': 'All courts are in play',
    'เลือกก๊วนที่ต้องการเข้าร่วม': 'Choose a game to join', 'เข้าร่วมก๊วน ↗': 'Join game ↗', 'ไปเช็คอิน': 'Go to check-in',
    'ดูก๊วนทั้งหมด': 'Browse all games', 'ออกจากระบบ': 'Log out', 'คิวของฉัน': 'MY QUEUE',
    'เลือกก๊วนที่ลงชื่อไว้ เพื่อดูสถานะและคิวลงสนาม': 'Choose a game you joined to view your status and court queue.',
    'เมื่อเข้าร่วมก๊วนแล้ว คิวของคุณจะแสดงที่นี่': 'Your queue will appear here after you join a game.',
    'ลำดับลงชื่อ': 'Signup position', 'กำลังลงสนาม': 'On court', 'ผู้จัดจัดคิวลงสนามให้แล้ว': 'Assigned to a court',
    'คิวรอของคุณ': 'Your queue position', 'กำลังอัปเดตคิว': 'Updating queue', 'เช็คอินเมื่อถึงสนาม เพื่อเข้าคิวรอจัดลงคอร์ท': 'Check in when you arrive to join the court queue.',
    'ยังไม่ระบุวัน': 'Days not set', 'ตรวจชื่อที่แสดงและระดับมืออีกครั้ง': 'Check your display name and playing level again',
    'จันทร์':'Monday', 'อังคาร':'Tuesday', 'พุธ':'Wednesday', 'พฤหัสบดี':'Thursday', 'ศุกร์':'Friday', 'เสาร์':'Saturday', 'อาทิตย์':'Sunday',
    'ลงชื่อแล้ว · เช็คอินเมื่อมาถึงสนาม': 'Joined · Check in when you arrive', 'กำลังเล่น': 'Playing', 'เตรียมลงสนาม': 'Getting ready to play',
    'เพิ่มเพื่อนเข้าคิว': 'Add friend to queue', 'ชื่อบัญชีต้องไม่ซ้ำ': 'Username must be unique', 'สร้างบัญชีผู้เล่น': 'Create player account',
    'เข้าใช้งานด้วยบัญชีของคุณ': 'Log in to your account', 'ลบบัญชี': 'Delete account',
    'หาก๊วน ↗': 'Find a game ↗',
    'ลงก๊วนใหม่ +': 'Create a game +', '+ เปิดก๊วน': '+ Create game', 'เลือกสนามจากคิวด้านข้าง · กด ↩ ที่ชื่อผู้เล่นเพื่อย้ายกลับไปท้ายคิว': 'Assign players from the queue · Press ↩ beside a player to send them to the end of the queue.',
    'สถิตินี้คำนวณจากการเข้าร่วม เช็คอิน และจบเกมที่บันทึกบนเซิร์ฟเวอร์': 'Stats are calculated from joined games, check-ins and completed matches saved on the server.',
    'มีเวลาว่างกับสนามในใจแล้ว? ลงรายละเอียดไว้ แล้วชวนคนที่อยากเล่นด้วยกันมาเติมทีม': 'Have a time and court in mind? Add the details and bring your crew together.',
    'ระบุระดับฝีมือก่อนลงเกม': 'Set the playing level before the game', 'หารค่าสนามกันได้โปร่งใส': 'Share the court fee transparently',
    'ชื่อก๊วน / ธีมการเล่น': 'Game name / theme', 'ชื่อสนามและย่าน': 'Court and area', 'ชื่อก๊วน': 'Game name',
    'ก๊วนและรายละเอียดจะบันทึกบนเซิร์ฟเวอร์': 'Your game details are saved on the server.', 'ดูสถานะสนามและคิว จัดผู้เล่นลงสนามได้จากหน้านี้': 'Track courts and queues, then assign players from this page.',
    'เลือกสนามจากคิวด้านข้าง': 'Assign players from the queue', 'เรียงตามเวลาเช็คอิน': 'Ordered by check-in time',
    'เช็คอินแล้วจึงจะอยู่ในคิวจัดสนาม · ใช้ระดับมือประกอบการจัดทีม': 'Players enter the court queue after check-in · Use levels to balance teams.',
    'อัปเดตคิวอัตโนมัติ': 'Queue updates live', 'เช็คอินเข้าก๊วน': 'GAME CHECK-IN', 'เช็คอินด้วยบัญชีที่เข้าสู่ระบบ ชื่อบัญชีและรหัสผ่านไม่ถูกเก็บในเบราว์เซอร์': 'Check in with your signed-in account. Your username and password are never stored in your browser.',
    'ข้อมูลบัญชีและกิจกรรมบันทึกบนเซิร์ฟเวอร์': 'Your account and game data are saved on the server.',
    'เข้าร่วมและเช็คอินด้วยบัญชีของคุณ · เช็คอินเมื่อมาถึงสนาม ·': 'Join and check in with your account · Check in when you arrive ·',
    'เกี่ยวกับบัญชี': 'About your account', 'หรือเปิดก๊วนใหม่ของคุณ ↗': 'Or create your own game ↗',
    'เลือกวันและเวลาที่สะดวก': 'Choose your preferred days and time', 'เล่นวันไหนบ้าง': 'Which days do you play?',
    'เลือกได้มากกว่า 1 วัน': 'Select more than one day', 'จบเกม / ปล่อยคิว': 'Finish game / release queue',
    'เพิ่มสนามทางแถบด้านซ้ายเพื่อเริ่มจัดผู้เล่น': 'Add a court above to start assigning players.',
    'เลือกก๊วนก่อนเพิ่มชื่อเพื่อน': 'Choose a game before adding a friend', 'ชื่อที่ใช้เรียกในก๊วน': 'Name to show in the game',
    'โปรไฟล์ผู้เล่น': 'Player profile', 'ผู้เล่น': 'Player', 'ผู้จัด': 'Organizer', 'คน': 'players', 'เกม': 'games', 'สนาม': 'courts',
    'ไม่มีก๊วนที่เปิดรับคน': 'No games are open for joining', 'FULL / เต็มแล้ว': 'FULL / FULL', 'OPEN / รับคน': 'OPEN / JOIN NOW',
    'เติมผู้เล่นให้ครบ ↗': 'Fill the court ↗', 'รอผู้จัดเพิ่มสนาม': 'Waiting for the organizer to add a court',
    'รอผู้จัดยืนยันสนาม': 'Waiting for the organizer to assign a court', 'ก๊วนเต็มแล้ว': 'This game is full',
    'ชื่อนี้อยู่ในก๊วนแล้ว': 'This name is already in the game', 'ชื่อเพื่อนต้องมีอย่างน้อย 2 ตัวอักษร': 'Friend’s name must be at least 2 characters',
    'เลือกผู้เล่นและสนามให้ถูกต้อง': 'Choose a player and court', 'ผู้เล่นหรือสนามเปลี่ยนแล้ว กรุณาโหลดข้อมูลใหม่': 'The player or court changed. Refresh and try again.',
    'สนามนี้มีผู้เล่นครบแล้ว': 'This court is full', 'ไม่มีคำสั่งนี้': 'Command not found',
    'ข้อมูลซ้ำหรือเปลี่ยนแปลงแล้ว กรุณาลองใหม่': 'Duplicate or changed data. Please try again.',
    'ระดับมือเพื่อน': 'Friend’s playing level', 'บันทึกมือ': 'Save level',
    'เลือกระดับมือและผู้เล่นให้ถูกต้อง': 'Choose a player and a valid level.',
    'เช็คอินให้เพื่อน': 'Check in a friend', 'จบเกม / ปล่อยคิว': 'Finish game / release queue',
    'ทุกสนามกำลังแข่ง': 'All courts are in play', 'เล่นวันไหนบ้าง': 'Which days do you play?',
    'เปิดโปรไฟล์ไม่ได้': 'Could not open profile', 'กรุณาเข้าสู่ระบบ': 'Please log in', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่': 'Your session expired. Please log in again.',
    'โทเคนความปลอดภัยไม่ถูกต้อง': 'The security token is invalid.', 'ไม่พบก๊วนนี้': 'Game not found', 'ไม่พบข้อมูลนี้': 'Information not found',
    'คำขอไม่ถูกต้อง': 'Invalid request', 'ข้อมูลคำขอใหญ่เกินกำหนด': 'Request data is too large', 'รูปแบบข้อมูลไม่ถูกต้อง': 'Invalid data format',
    'ต้องเข้าร่วมก๊วนก่อนจึงจะเพิ่มชื่อเพื่อนได้': 'Join the game before adding a friend.', 'มีเพียงผู้จัดที่เช็คอินให้ผู้เล่นได้': 'Only the organizer can check in players.',
    'ชื่อบัญชีต้องยาว 4–24 ตัว ใช้ a-z, 0-9 หรือ _': 'Username must be 4–24 characters and use only a-z, 0-9 or _.',
    'ชื่อที่แสดงต้องมีอย่างน้อย 2 ตัวอักษร': 'Display name must be at least 2 characters.', 'รหัสผ่านต้องยาว 10–128 ตัวอักษร': 'Password must be 10–128 characters.',
    'เลือกระดับฝีมือไม่ถูกต้อง': 'Choose a valid playing level.', 'ชื่อบัญชีหรือชื่อที่แสดงนี้ถูกใช้แล้ว': 'That username or display name is already in use.',
    'กรอกชื่อบัญชีและรหัสผ่านให้ครบ': 'Enter your username and password.', 'ชื่อบัญชีหรือรหัสผ่านไม่ถูกต้อง': 'Incorrect username or password.',
    'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาที': 'Too many login attempts. Please wait 15 minutes.',
    'ชื่อนี้เป็นบัญชีผู้ใช้แล้ว กรุณาให้เจ้าของบัญชีลงชื่อเอง': 'This name belongs to an account. Ask the account owner to join themselves.',
    'ชื่อสนามต้องมีอย่างน้อย 2 ตัวอักษร': 'Court name must be at least 2 characters.', 'ก๊วนหนึ่งเพิ่มได้สูงสุด 12 สนาม': 'A game can have up to 12 courts.',
    'ผู้เล่นคนนี้ไม่ได้อยู่ในสนามแล้ว กรุณาโหลดข้อมูลใหม่': 'This player is no longer on the court. Refresh and try again.',
    'ไม่พบสนามนี้': 'Court not found', 'สนามต้องมีผู้เล่นครบ 4 คนก่อนจบเกม': 'A court needs 4 players before a game can finish.',
    'บัญชีนี้ลงชื่อในก๊วนแล้ว': 'This account has already joined the game.', 'ต้องลงชื่อเข้าก๊วนก่อนเช็คอิน': 'Join the game before checking in.',
    'ไม่พบผู้เล่นที่ลงชื่อในก๊วนนี้': 'Player not found in this game.', 'ตรวจเวลาและตัวเลขอีกครั้ง': 'Check the time and numbers.',
    'ข้อมูลก๊วนไม่อยู่ในช่วงที่กำหนด': 'Game details are outside the allowed range.', 'เฉพาะบัญชีผู้จัดเท่านั้นที่สร้างก๊วนได้': 'Only organizer accounts can create games.',
    'คำสั่งนี้ใช้ได้เฉพาะผู้จัดก๊วน': 'Only the game organizer can use this action.',
    'ติดต่อเซิร์ฟเวอร์ไม่ได้ เปิดเว็บด้วยคำสั่งใน README ก่อน': 'Cannot reach the server. Start it using the instructions in README.',
    'คำขอไม่สำเร็จ': 'Request failed', 'ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจว่าเซิร์ฟเวอร์กำลังทำงาน แล้วลองโหลดหน้านี้อีกครั้ง': 'Cannot reach the server. Check that it is running, then reload this page.',
    'เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบด้วยบัญชีของคุณก่อน': 'Your session expired or you are not signed in. Please log in with your account.',
    'เข้าสู่ระบบเพื่อดูโปรไฟล์': 'Log in to view your profile', 'กลับไปหน้าเข้าสู่ระบบ ↗': 'Back to login ↗', 'ไปหน้าเข้าสู่ระบบ ↗': 'Go to login ↗'
  ,
    // LOGIN PAGE
    'ก๊วนแบดมินตัน': 'Badminton Games',
    'จัดการก๊วน/คิว': 'Manage Games / Queue',
    'สนุกกับแบดมินตัน': 'Enjoy Badminton',
    'ไปด้วยกันกับเรา': 'Join Us',
    'ค้นหาก๊วนแบดมินตัน พบปะเพื่อนใหม่ จัดการคิวและเข้าร่วมกิจกรรมได้ง่าย ๆ ในที่เดียว': 'Find badminton games, meet new friends, manage queues and join activities in one place.',
    '🏸 เล่นแบดมินตัน': '🏸 Play Badminton',
    '⚡ จัดการคิว': '⚡ Manage Queue',
    '🤝 พบเพื่อนใหม่': '🤝 Meet New Friends',
    'บัญชีผู้เล่น': 'Player Account',
    'สมัครสมาชิก': 'Register',
    'เข้าสู่ระบบ': 'Log In',
    'ชื่อผู้ใช้ (ภาษาอังกฤษ)': 'Username (English only)',
    'ชื่อที่แสดงในระบบ': 'Display Name',
    'กรอกชื่อที่ต้องการแสดง': 'Enter your display name',
    'รหัสผ่าน (อย่างน้อย 10 ตัว)': 'Password (at least 10 characters)',
    'ระดับฝีมือ': 'Playing Level',
    'เข้าสู่ระบบผู้เล่น': 'Log In as Player',
    'บัญชีผู้จัดก๊วน': 'Organizer Account',
    'เข้าสู่ระบบผู้จัด': 'Log In as Organizer',
    'ชื่อผู้ใช้ผู้จัด': 'Organizer Username',
    'สำหรับผู้ที่มีบัญชีผู้จัดก๊วนแล้วเท่านั้น': 'For approved organizers only',
    'ต้องการเป็นผู้จัดก๊วน?': 'Want to become an Organizer?',
    'สมัครสมาชิกด้วยบัญชีผู้เล่นก่อน': 'Register a player account first',
    'ส่งคำขอสมัครเป็นผู้จัดก๊วน': 'Submit an organizer access request',
    'รอผู้ดูแลตรวจสอบและอนุมัติคำขอ': 'Wait for administrator approval',
    'เมื่อได้รับอนุมัติแล้วจึงจะสามารถใช้งานระบบผู้จัดได้': 'You can use organizer features after approval.',
    'กรุณาใช้บัญชีของตนเองและเก็บรักษารหัสผ่านไว้เป็นความลับ หากยังไม่มีบัญชีผู้เล่นสามารถสมัครสมาชิกได้จากช่องด้านซ้าย': 'Use your own account and keep your password private. If you do not have an account, register using the form on the left.',
    'ดูวิธีใช้งานเว็บไซต์': 'How to Use This Website',
    'ชุมชนคนรักกีฬาแบดมินตัน': 'Badminton Community',
    'ชื่อผู้ใช้': 'Username',
    'ชื่อที่แสดงในระบบ': 'Display Name',
    'กรอกชื่อที่ต้องการแสดง': 'Enter your display name',
    'ชื่อผู้ใช้ (ภาษาอังกฤษ)': 'Username (English only)',
    'ชื่อเล่นเฉพาะของคุณ': 'Choose your display name',
    'BADMINTON COMMUNITY • PLAY HARD, HAVE FUN': 'BADMINTON COMMUNITY • PLAY HARD, HAVE FUN'
};

  const WEEKDAY_EN = { 'จันทร์':'Mon', 'อังคาร':'Tue', 'พุธ':'Wed', 'พฤหัสบดี':'Thu', 'ศุกร์':'Fri', 'เสาร์':'Sat', 'อาทิตย์':'Sun' };

  function tr(value) {
    if (typeof value !== 'string' || language !== 'en') return value;
    if (ENGLISH[value]) return ENGLISH[value];
    const arrowSuffix = value.match(/^(.*?)(\s+[↗→←])$/);
    if (arrowSuffix && ENGLISH[arrowSuffix[1]]) return `${ENGLISH[arrowSuffix[1]]} ${arrowSuffix[2].trim()}`;
    let match = value.match(/^มือ (BG|N|S-|S|S\+|P-|P\+)$/);
    if (match) return `Level ${match[1]}`;
    match = value.match(/^สวัสดี (.+)$/);
    if (match) return `Hello, ${match[1]}`;
    match = value.match(/^บัญชี @(.+) · (ผู้จัด|ผู้เล่น)$/);
    if (match) return `Account @${match[1]} · ${match[2] === 'ผู้จัด' ? 'Organizer' : 'Player'}`;
    match = value.match(/^เช็คอินแล้ว · คิวรอ #?(\d+)$/);
    if (match) return `Checked in · Queue #${match[1]}`;
    match = value.match(/^เพิ่ม (.+) และเช็คอินเข้าคิวแล้ว$/);
    if (match) return `Added ${match[1]} and checked in`;
    match = value.match(/^เพิ่มชื่อ (.+) เข้าคิวแล้ว$/);
    if (match) return `Added ${match[1]} to the queue`;
    match = value.match(/^เช็คอินให้ (.+) แล้ว$/);
    if (match) return `Checked in ${match[1]}`;
    match = value.match(/^ปรับระดับมือของ (.+) สำหรับก๊วนนี้แล้ว$/);
    if (match) return `Updated ${match[1]}’s level for this game`;
    match = value.match(/^รับเพิ่มได้ (\d+) คน · (\d+) สนาม$/);
    if (match) return `${match[1]} open spots · ${match[2]} courts`;
    match = value.match(/^รอเพิ่ม (\d+) คน$/);
    if (match) return `Waiting for ${match[1]} more`;
    match = value.match(/^ต้องเพิ่มอีก (\d+) คน · เช็คอินรออยู่ (\d+) คน$/);
    if (match) return `${match[1]} more needed · ${match[2]} checked in and waiting`;
    match = value.match(/^เช็คอินแล้ว · มีที่ว่าง (\d+) คนในสนาม$/);
    if (match) return `Checked in · ${match[1]} open spots on court`;
    match = value.match(/^เช็คอินแล้ว · ประมาณ (\d+) รอบก่อนถึงคิว$/);
    if (match) return `Checked in · About ${match[1]} rounds to your turn`;
    match = value.match(/^รออีกประมาณ (\d+) คิว$/);
    if (match) return `About ${match[1]} queue(s) to go`;
    match = value.match(/^ฝั่ง ([AB])$/);
    if (match) return `Side ${match[1]}`;
    match = value.match(/^กำลังเล่น(.*)$/);
    if (match) return `Playing${match[1] ? ` ${match[1].replace('ที่ ', 'at ')}` : ''}`;
    match = value.match(/^เตรียมลงสนาม(.*)$/);
    if (match) return `Getting ready${match[1] ? ` · ${match[1].replace('ที่ ', 'at ')}` : ''}`;
    match = value.match(/^รอเพิ่ม (\d+) คน$/);
    if (match) return `Waiting for ${match[1]} more`;
    match = value.match(/^ต้องเพิ่มอีก (\d+) คน · เช็คอินรออยู่ (\d+) คน$/);
    if (match) return `${match[1]} more needed · ${match[2]} checked in and waiting`;
    match = value.match(/^เช็คอินแล้ว · มีที่ว่าง (\d+) คนในสนาม$/);
    if (match) return `Checked in · ${match[1]} open spots on court`;
    match = value.match(/^เช็คอินแล้ว · ประมาณ (\d+) รอบก่อนถึงคิว$/);
    if (match) return `Checked in · About ${match[1]} rounds to your turn`;
    match = value.match(/^รออีกประมาณ (\d+) คิว$/);
    if (match) return `About ${match[1]} queue(s) to go`;
    match = value.match(/^ทุกสนามกำลังแข่ง$/);
    if (match) return 'All courts are in play';
    match = value.match(/^ต้องมีผู้เล่นเช็คอินรออีก (\d+) คน$/);
    if (match) return `Need ${match[1]} more checked-in player(s)`;
    match = value.match(/^เช็คอินแล้ว · รอผู้เล่นครบ 4 คน$/);
    if (match) return 'Checked in · Waiting for 4 players';
    return value;
  }

  function setText(element, value) {
    if (!element) return;
    element.textContent = value;
    const textNode = element.firstChild;
    if (textNode && textNode.nodeType === Node.TEXT_NODE) {
      textSources.set(textNode, value);
      textNode.nodeValue = tr(value);
    }
  }

  function translateStatic(root = document.body) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      if (!textSources.has(textNode)) textSources.set(textNode, textNode.nodeValue);
      const source = textSources.get(textNode);
      const space = source.match(/^\s*/)?.[0] || '';
      const tail = source.match(/\s*$/)?.[0] || '';
      textNode.nodeValue = `${space}${rawTextNodes.has(textNode) ? source.trim() : tr(source.trim())}${tail}`;
    }
    const attributes = ['placeholder', 'aria-label', 'title'];
    root.querySelectorAll('*').forEach(element => {
      let sources = attributeSources.get(element);
      if (!sources) { sources = {}; attributeSources.set(element, sources); }
      for (const name of attributes) {
        if (!element.hasAttribute(name)) continue;
        if (!(name in sources)) sources[name] = element.getAttribute(name);
        element.setAttribute(name, tr(sources[name]));
      }
    });
  }

  function installLanguageControl() {
    document.documentElement.lang = language;
    const titleEnglish = {
      'เข้าสู่ระบบ | SMASH CLUB': 'Log in | SMASH CLUB', 'หาก๊วนแบด | SMASH CLUB': 'Find a game | SMASH CLUB',
      'เช็คอินก๊วนแบด | SMASH CLUB': 'Game check-in | SMASH CLUB', 'สร้างก๊วนแบด | SMASH CLUB': 'Create a game | SMASH CLUB',
      'หน้าผู้จัด | SMASH CLUB': 'Organizer desk | SMASH CLUB', 'โปรไฟล์ผู้เล่น | SMASH CLUB': 'Player profile | SMASH CLUB',
      'วิธีใช้งาน | SMASH CLUB': 'How it works | SMASH CLUB'
    };
    const titleThai = document.title;
    document.title = language === 'en' ? (titleEnglish[titleThai] || titleThai) : titleThai;
    const nav = document.querySelector('.nav');
    if (nav && !nav.querySelector('.language-toggle')) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'language-toggle';
      toggle.setAttribute('aria-label', 'Switch language / เปลี่ยนภาษา');
      toggle.addEventListener('click', () => {
        language = language === 'th' ? 'en' : 'th';
        localStorage.setItem('smash-language', language);
        document.documentElement.lang = language;
        document.title = language === 'en' ? (titleEnglish[titleThai] || titleThai) : titleThai;
        document.body.classList.toggle('is-english', language === 'en');
        translateStatic();
        renderAll();
        updateLanguageControl();
      });
      nav.insertBefore(toggle, nav.querySelector('.menu-checkbox'));
    }
    document.body.classList.toggle('is-english', language === 'en');
    translateStatic();
    updateLanguageControl();
    installSportDecor();
  }

  function updateLanguageControl() {
    const toggle = document.querySelector('.language-toggle');
    if (!toggle) return;
    toggle.innerHTML = language === 'th'
      ? '<span class="language-current">TH</span><span class="language-divider">/</span><span>EN</span>'
      : '<span>TH</span><span class="language-divider">/</span><span class="language-current">EN</span>';
  }

  function installSportDecor() {
    if (document.querySelector('.court-atmosphere')) return;
    const decor = document.createElement('div');
    decor.className = 'court-atmosphere';
    if ((location.pathname.split('/').pop() || 'bad.html') === 'bad.html') decor.classList.add('login-atmosphere');
    decor.setAttribute('aria-hidden', 'true');
    decor.innerHTML = '<svg class="ambient-court" viewBox="0 0 360 520" focusable="false"><rect x="20" y="18" width="320" height="484" rx="3"/><path d="M20 82h320M20 438h320M76 18v484M284 18v484M76 82h208M76 438h208M180 18v484"/><circle cx="180" cy="260" r="2"/></svg><span class="shuttle-glow"></span><img class="ambient-shuttle" src="shuttlecock.svg?v=shuttlecock-hero-1" alt="">';
    document.body.prepend(decor);
  }

  function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== '') setText(element, text);
    return element;
  }

  function rawNode(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== '') {
      element.textContent = text;
      if (element.firstChild) {
        textSources.set(element.firstChild, text);
        rawTextNodes.add(element.firstChild);
      }
    }
    return element;
  }

  function skillTag(player) {
    return player.level ? node('span', 'player-skill', `มือ ${player.level}`) : null;
  }

  function levelSelect(value = 'BG', className = '') {
    const select = document.createElement('select');
    if (className) select.className = className;
    for (const level of LEVEL_ORDER) {
      const option = document.createElement('option');
      option.value = level;
      setText(option, level);
      select.append(option);
    }
    select.value = LEVELS.has(value) ? value : 'BG';
    return select;
  }

  function announce(message) {
    const toast = document.querySelector('#toast');
    if (!toast) return;
    setText(toast, message);
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3200);
  }

  function csrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)smash_csrf=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  async function api(path, options = {}) {
    const method = options.method || 'GET';
    const headers = { Accept: 'application/json' };
    const init = { method, headers, credentials: 'same-origin', cache: 'no-store' };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    if (method !== 'GET' && path !== '/api/login' && path !== '/api/register') {
      headers['X-CSRF-Token'] = csrfToken();
    }
    let response;
    try {
      response = await fetch(path, init);
    } catch {
      throw new Error('ติดต่อเซิร์ฟเวอร์ไม่ได้ เปิดเว็บด้วยคำสั่งใน README ก่อน');
    }
    let data = {};
    let isJson = false;
    try { data = await response.json(); isJson = true; } catch { /* explain when opened without the API server */ }
    if (!isJson && path.startsWith('/api/')) {
      throw new Error('บัญชีผู้เล่นต้องใช้เซิร์ฟเวอร์ของ SMASH CLUB: เปิด Terminal ในโฟลเดอร์ badweb แล้วรัน py server.py จากนั้นเข้า http://127.0.0.1:8000/bad.html');
    }
    if (!response.ok) {
      const error = new Error(tr(data.error || 'คำขอไม่สำเร็จ'));
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function profile() {
    return currentUser || { id: '', username: '', displayName: '', level: 'BG', role: 'player', stats: { joinedGroups: 0, checkedIns: 0, gamesPlayed: 0 } };
  }

  function formatDays(days) {
    if (!Array.isArray(days) || !days.length) return tr('ยังไม่ระบุวัน');
    return days.map(day => language === 'en' ? (WEEKDAY_EN[day] || day) : day).join(' · ');
  }

  function waitingPlayers(session) {
    return session.players.filter(player => player.status === 'waiting' && player.checkedIn).sort((a, b) => a.queueNo - b.queueNo);
  }

  function activePlayers(session, court) {
    const ids = new Set(court.playerIds);
    return session.players.filter(player => ids.has(player.id) && (player.status === 'playing' || player.status === 'assigned'));
  }

  function getSession(id) { return sessions.find(session => session.id === id) || null; }
  function canManage(session) { return currentUser?.role === 'organizer' || session?.ownerId === currentUser?.id; }

  async function refreshUser() {
    const result = await api('/api/me');
    currentUser = result.user;
  }

  async function refreshOrganizerRequest() {
    const result = await api('/api/organizer-request');
    organizerRequestStatus = result.status;
  }

  async function refreshEvents() {
    const result = await api('/api/events');
    sessions = result.events;
    if (!sessions.some(session => session.id === activeSessionId)) activeSessionId = sessions[0]?.id || '';
    if (!sessions.some(session => session.id === activeCheckinSessionId)) activeCheckinSessionId = sessions[0]?.id || '';
  }

  async function refreshApp() {
    const requests = [refreshUser(), refreshEvents()];
    if (document.querySelector('#organizer-request-panel')) requests.push(refreshOrganizerRequest());
    await Promise.all(requests);
    document.querySelectorAll('[data-organizer-only]').forEach(element => {
      element.hidden = currentUser?.role !== 'organizer';
    });
    renderAll();
  }

  async function refreshLiveState() {
    if (document.hidden || liveRefreshInProgress) return;
    liveRefreshInProgress = true;
    try {
      const previousState = JSON.stringify(sessions);
      await refreshEvents();
      if (JSON.stringify(sessions) === previousState) return;
      renderCards();
      renderSessionOptions();
      renderManager();
      renderCheckin();
      renderProfile();
    } catch (error) {
      if (error.status === 401) window.location.replace('bad.html?mode=login#login-options');
    } finally {
      liveRefreshInProgress = false;
    }
  }

  function startLiveUpdates() {
    if (liveRefreshTimer) return;
    liveRefreshTimer = window.setInterval(refreshLiveState, 10000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshLiveState();
    });
  }

  function renderCards() {
    const root = document.querySelector('#meetups');
    if (!root) return;
    root.replaceChildren();
    const list = sessions.filter(session => currentFilter === 'ทั้งหมด' || String(session.level || '').split(/[,\s]+/).includes(currentFilter));
    if (!list.length) {
      const empty = node('div', 'empty');
      empty.append(node('p', '', 'ยังไม่มีก๊วนในหมวดนี้'));
      if (currentUser?.role === 'organizer') {
        const createLink = node('a', 'page-card-arrow', 'สร้างก๊วนใหม่ ↗');
        createLink.href = 'create.html';
        empty.append(createLink);
      }
      root.append(empty);
      return;
    }
    for (const session of list) {
      const checked = session.players.filter(player => player.checkedIn).length;
      const card = node('article', 'card');
      const top = node('div', 'card-top');
      top.append(
        node('span', `badge ${session.players.length >= session.capacity ? 'full' : ''}`, session.players.length >= session.capacity ? 'FULL / เต็มแล้ว' : 'OPEN / รับคน'),
        node('span', 'level', session.level)
      );
      card.append(top, rawNode('h3', '', session.title));
      const meta = node('div', 'meta');
      meta.append(
        node('span', '', `⌖　${session.venue}`),
        node('span', '', language === 'en' ? `▦　${formatDays(session.days)} · ${session.time}` : `▦　${formatDays(session.days)} · ${session.time} น.`),
        node('span', '', language === 'en' ? `฿　About ${Number(session.fee).toLocaleString('en-US')} / player` : `฿　ประมาณ ${Number(session.fee).toLocaleString('th-TH')} / คน`),
        node('span', 'checkin-count', language === 'en' ? `${checked} / ${session.players.length} players checked in` : `เช็คอินแล้ว ${checked} / ${session.players.length} คน`)
      );
      card.append(meta);
      const signedUpPlayer = session.players.find(player => player.id === currentUser.id);
      if (signedUpPlayer) {
        let statusText = language === 'en' ? 'Joined · Check in when you arrive' : 'ลงชื่อแล้ว · เช็คอินเมื่อมาถึงสนาม';
        if (signedUpPlayer.status === 'playing') {
          const court = session.courts.find(item => item.playerIds.includes(signedUpPlayer.id));
          statusText = language === 'en'
            ? `Playing${court ? ` at ${court.name}` : ''}${signedUpPlayer.teamSide ? ` · Side ${signedUpPlayer.teamSide}` : ''}`
            : `กำลังเล่น${court ? `ที่ ${court.name}` : ''}${signedUpPlayer.teamSide ? ` · ฝั่ง ${signedUpPlayer.teamSide}` : ''}`;
        } else if (signedUpPlayer.status === 'assigned') {
          const court = session.courts.find(item => item.playerIds.includes(signedUpPlayer.id));
          statusText = language === 'en' ? `Getting ready${court ? ` · ${court.name}` : ''}` : `เตรียมลงสนาม${court ? ` · ${court.name}` : ''}`;
        } else if (signedUpPlayer.checkedIn) {
          const position = waitingPlayers(session).findIndex(player => player.id === signedUpPlayer.id) + 1;
          statusText = language === 'en' ? `Checked in · Queue #${position}` : `เช็คอินแล้ว · คิวรอ #${position}`;
        }
        card.append(node('p', 'my-queue-status', statusText));
      }
      if (signedUpPlayer && session.players.length < session.capacity) {
        const guestForm = node('form', 'group-guest-form');
        const guestLabel = node('label', '', 'ฝากเพิ่มชื่อเพื่อนเข้าก๊วน');
        const guestInput = document.createElement('input');
        guestInput.type = 'text';
        guestInput.name = 'guestName';
        guestInput.placeholder = tr('ชื่อเพื่อน');
        guestInput.autocomplete = 'off';
        guestInput.maxLength = 24;
        guestInput.required = true;
        guestLabel.append(guestInput);
        const guestLevelLabel = node('label', '', 'ระดับมือเพื่อน');
        const guestLevel = levelSelect('BG', 'guest-level-select');
        guestLevelLabel.append(guestLevel);
        const guestButton = node('button', 'btn', 'เพิ่มเพื่อนเข้าคิว');
        guestButton.type = 'submit';
        guestForm.append(guestLabel, guestLevelLabel, guestButton, node('small', '', 'เพื่อนจะเข้าคิวเป็นผู้เล่นรับเชิญ และให้ผู้จัดเช็คอินเมื่อมาถึง'));
        guestForm.addEventListener('submit', event => {
          event.preventDefault();
          if (!guestForm.reportValidity()) return;
          addGroupGuest(session.id, guestInput.value.trim(), guestLevel.value, guestInput);
        });
        card.append(guestForm);

      }
      const bottom = node('div', 'card-bottom');
      const spots = node('span', 'spots');
      spots.append(node('b', '', String(Math.max(0, session.capacity - session.players.length))), document.createTextNode(` / ${session.capacity} SPOTS`));
      const actions = node('div', 'card-actions');
      const checkin = node('a', 'checkin-link', 'เช็คอิน →');
      checkin.href = 'checkin.html';
      const join = node('button', 'btn join', 'เข้าร่วม ↗');
      join.type = 'button';
      join.disabled = session.players.length >= session.capacity || session.players.some(player => player.id === currentUser.id);
      setText(join, session.players.some(player => player.id === currentUser.id) ? 'ลงชื่อแล้ว ✓' : 'เข้าร่วม ↗');
      join.addEventListener('click', () => joinSession(session.id));
      actions.append(checkin, join);
      bottom.append(spots, actions);
      card.append(bottom);
      root.append(card);
    }
  }

  async function joinSession(id) {
    try {
      await api(`/api/events/${encodeURIComponent(id)}/join`, { method: 'POST', body: {} });
      await refreshApp();
      announce('ลงชื่อเข้าก๊วนแล้ว เมื่อถึงสนามอย่าลืมเช็คอิน');
    } catch (error) { announce(error.message); }
  }

  async function addGroupGuest(eventId, name, level, input) {
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/add-guest`, {
        method: 'POST', body: { name, level, checkIn: false }
      });
      input.value = '';
      await refreshApp();
      announce(`เพิ่มชื่อ ${name} เข้าคิวแล้ว`);
    } catch (error) { announce(error.message); }
  }

  function fillEventSelect(select, list, selectedId) {
    select.replaceChildren();
    if (!list.length) {
      const option = document.createElement('option');
      option.value = '';
      setText(option, 'ยังไม่มีก๊วน');
      select.append(option);
      return '';
    }
    for (const session of list) {
      const option = document.createElement('option');
      option.value = session.id;
      setText(option, `${session.title} · ${formatDays(session.days)}`);
      select.append(option);
    }
    const id = list.some(session => session.id === selectedId) ? selectedId : list[0].id;
    select.value = id;
    return id;
  }

  function renderSessionOptions() {
    const select = document.querySelector('#manage-session');
    if (!select) return;
    const manageable = sessions.filter(canManage);
    activeSessionId = fillEventSelect(select, manageable, activeSessionId);
  }

  function renderCheckin() {
    const select = document.querySelector('#checkin-session');
    const list = document.querySelector('#checkin-list');
    if (!select || !list) return;
    activeCheckinSessionId = fillEventSelect(select, sessions, activeCheckinSessionId);
    const identity = document.querySelector('#checkin-identity');
    if (identity) setText(identity, language === 'en' ? `Checking in as ${profile().displayName} · @${profile().username}` : `เช็คอินในชื่อ ${profile().displayName} · @${profile().username}`);
    const session = getSession(activeCheckinSessionId);
    const guestForm = document.querySelector('#add-guest-form');
    if (guestForm) guestForm.hidden = !session || !canManage(session);
    const count = document.querySelector('#checkin-count');
    list.replaceChildren();
    if (!session) {
      if (count) setText(count, '');
      list.append(node('p', 'manager-empty', 'ยังไม่มีก๊วนให้เช็คอิน'));
      return;
    }
    const checked = session.players.filter(player => player.checkedIn).length;
    if (count) setText(count, language === 'en' ? `${checked} of ${session.players.length} players checked in` : `${checked} จาก ${session.players.length} คนเช็คอินแล้ว`);
    for (const player of session.players) {
      const row = node('div', 'attendance-row');
      const name = rawNode('b', '', player.name);
      if (player.isGuest) name.append(node('span', 'guest-player-badge', 'รับเชิญ'));
      row.append(name, node('span', player.checkedIn ? 'attendance-status present' : 'attendance-status absent', player.checkedIn ? 'เช็คอินแล้ว' : 'ยังไม่เช็คอิน'));
      if (!player.checkedIn && canManage(session)) {
        const checkinButton = node('button', 'btn checkin-roster-action', 'เช็คอินให้เพื่อน');
        checkinButton.type = 'button';
        checkinButton.setAttribute('aria-label', language === 'en' ? `Check in ${player.name}` : `เช็คอินให้ ${player.name}`);
        checkinButton.addEventListener('click', () => checkinPlayerFor(session.id, player));
        row.append(checkinButton);
      }
      list.append(row);
    }
  }

  async function submitCheckin(event) {
    event.preventDefault();
    if (!activeCheckinSessionId) return announce('ยังไม่มีก๊วนให้เช็คอิน');
    try {
      await api(`/api/events/${encodeURIComponent(activeCheckinSessionId)}/checkin`, { method: 'POST', body: {} });
      await refreshApp();
      announce('เช็คอินสำเร็จ ผู้จัดจะเห็นชื่อคุณในคิว');
    } catch (error) { announce(error.message); }
  }

  async function checkinPlayerFor(eventId, player) {
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/checkin-player`, {
        method: 'POST', body: { playerId: player.id }
      });
      await refreshApp();
      announce(`เช็คอินให้ ${player.name} แล้ว`);
    } catch (error) { announce(error.message); }
  }

  async function addGuestAttendee(event) {
    event.preventDefault();
    if (!activeCheckinSessionId) return announce('เลือกก๊วนก่อนเพิ่มชื่อเพื่อน');
    const input = document.querySelector('#guest-name');
    const name = input?.value.trim();
    if (!name) return announce('กรอกชื่อเพื่อนก่อน');
    try {
      await api(`/api/events/${encodeURIComponent(activeCheckinSessionId)}/add-guest`, {
        method: 'POST', body: { name, level: document.querySelector('#guest-level')?.value || 'BG', checkIn: true }
      });
      input.value = '';
      await refreshApp();
      announce(`เพิ่ม ${name} และเช็คอินเข้าคิวแล้ว`);
    } catch (error) { announce(error.message); }
  }

  function renderManager() {
    const summary = document.querySelector('#manager-summary');
    if (!summary) return;
    const courtList = document.querySelector('#court-list');
    const waitingList = document.querySelector('#waiting-list');
    const attendanceList = document.querySelector('#attendance-list');
    const courtCount = document.querySelector('#court-count');
    const attendanceCount = document.querySelector('#attendance-count');
    const courtForm = document.querySelector('#add-court-form');
    const deleteButton = document.querySelector('#delete-group-button');
    const session = getSession(activeSessionId);
    summary.replaceChildren();
    courtList.replaceChildren();
    waitingList.replaceChildren();
    attendanceList?.replaceChildren();
    if (courtCount) setText(courtCount, '');
    if (attendanceCount) setText(attendanceCount, '');
    courtForm?.querySelectorAll('input, button').forEach(control => { control.disabled = !session || !canManage(session); });
    if (deleteButton) deleteButton.disabled = !session || !canManage(session);
    if (!session || !canManage(session)) {
      summary.append(node('p', 'manager-empty', sessions.length ? 'เลือกก๊วนที่คุณเป็นผู้จัด หรือเข้าสู่ระบบบัญชีผู้จัด' : 'ยังไม่มีก๊วน สร้างก๊วนแรกเพื่อเริ่มจัดสนาม'));
      return;
    }
    const waiting = waitingPlayers(session);
    const checkedCount = session.players.filter(player => player.checkedIn).length;
    const playingCount = session.players.filter(player => player.status !== 'waiting').length;
    const stats = [
      ['ผู้ลงชื่อ', `${session.players.length} / ${session.capacity}`],
      ['เช็คอินแล้ว', language === 'en' ? `${checkedCount} players` : `${checkedCount} คน`],
      ['จัดลงสนามแล้ว', language === 'en' ? `${playingCount} players` : `${playingCount} คน`],
      ['รอคิว', language === 'en' ? `${waiting.length} players` : `${waiting.length} คน`],
      ['จบเกมแล้ว', language === 'en' ? `${session.gamesFinished} games` : `${session.gamesFinished} เกม`]
    ];
    for (const [label, value] of stats) {
      const item = node('div', 'manager-stat');
      item.append(node('span', '', label), node('b', '', value));
      summary.append(item);
    }
    const openSlots = session.courts.reduce((sum, court) => sum + Math.max(0, 4 - court.playerIds.length), 0);
    if (courtCount) setText(courtCount, language === 'en' ? `${openSlots} open spots · ${session.courts.length} courts` : `รับเพิ่มได้ ${openSlots} คน · ${session.courts.length} สนาม`);
    if (!session.courts.length) courtList.append(node('p', 'manager-empty', 'เพิ่มสนามทางแถบด้านซ้ายเพื่อเริ่มจัดผู้เล่น'));
    for (const court of session.courts) {
      const players = activePlayers(session, court);
      const full = court.playerIds.length === 4;
      const panel = node('article', `court-panel ${court.playerIds.length ? 'in-play' : ''}`);
      const heading = node('div', 'court-panel-head');
      heading.append(rawNode('strong', '', court.name), node('span', full ? 'court-status busy' : 'court-status', full ? (language === 'en' ? 'IN PLAY' : 'กำลังแข่ง') : court.playerIds.length ? (language === 'en' ? `Waiting for ${4 - court.playerIds.length} more` : `รอเพิ่ม ${4 - court.playerIds.length} คน`) : 'สนามว่าง'));
      panel.append(heading);
      const lineup = node('div', 'lineup');
      if (players.length) {
        players.forEach(player => {
          const chip = node('div', 'player-chip');
          chip.append(node('span', 'player-chip-side', player.teamSide ? (language === 'en' ? `Side ${player.teamSide}` : `ฝั่ง ${player.teamSide}`) : 'กำลังจัดทีม'));
          const playerName = rawNode('b', '', player.name);
          if (player.isGuest) playerName.append(node('span', 'guest-player-badge', 'รับเชิญ'));
          chip.append(playerName);
          const skill = skillTag(player);
          if (skill && !player.isGuest) chip.append(skill);
          const remove = node('button', 'remove-court-player', '↩');
          remove.type = 'button';
          remove.title = language === 'en' ? 'Move player back to the queue' : 'ย้ายผู้เล่นออกจากสนามกลับไปต่อคิว';
          remove.setAttribute('aria-label', language === 'en' ? `Move ${player.name} from court back to queue` : `ย้าย ${player.name} ออกจากสนามกลับไปต่อคิว`);
          remove.addEventListener('click', () => removeCourtPlayer(session.id, player));
          chip.append(remove);
          lineup.append(chip);
        });
      } else lineup.append(node('span', 'lineup-empty', 'ยังไม่มีผู้เล่นลงสนาม'));
      panel.append(lineup);
      const actions = node('div', 'court-actions');
      const action = node('button', `btn ${full ? 'finish-btn' : ''}`, full ? 'จบเกม / ปล่อยคิว' : court.playerIds.length ? 'เติมผู้เล่นให้ครบ ↗' : 'จัด 4 คนลงสนาม ↗');
      action.type = 'button';
      action.disabled = full ? players.length !== 4 : waiting.length < 4 - court.playerIds.length;
      action.addEventListener('click', () => full ? finishGame(session.id, court.id) : assignNext(session.id, court.id));
      actions.append(action);
      if (!full && waiting.length < 4 - court.playerIds.length) actions.append(node('span', 'action-hint', language === 'en' ? `${4 - court.playerIds.length} more needed · ${waiting.length} checked in and waiting` : `ต้องเพิ่มอีก ${4 - court.playerIds.length} คน · เช็คอินรออยู่ ${waiting.length} คน`));
      panel.append(actions);
      courtList.append(panel);
    }
    const totalCourts = Math.max(1, session.courts.length);
    for (const [index, player] of waiting.entries()) {
      const row = node('div', 'wait-row');
      row.append(node('span', 'wait-position', `#${index + 1}`));
      const details = node('div', 'wait-details');
      const identity = node('div', 'wait-player-name');
      const playerName = rawNode('b', '', player.name);
      if (player.isGuest) playerName.append(node('span', 'guest-player-badge', 'รับเชิญ'));
      identity.append(playerName);
      const skill = skillTag(player);
      if (skill && !player.isGuest) identity.append(skill);
      details.append(identity, node('span', '', 'เช็คอินแล้ว · รอจัดลงสนาม'));
      const turns = index < openSlots ? 0 : Math.floor((index - openSlots) / (totalCourts * 4)) + 1;
      row.append(details, node('span', 'wait-estimate', turns ? (language === 'en' ? `About ${turns} queue(s) to go` : `รออีกประมาณ ${turns} คิว`) : 'คิวถัดไป'));
      const assignment = node('div', 'wait-assign');
      const select = document.createElement('select');
      select.className = 'assign-select';
      select.setAttribute('aria-label', language === 'en' ? `Choose a court for ${player.name}` : `เลือกสนามให้ ${player.name}`);
      for (const court of session.courts.filter(item => item.playerIds.length < 4)) {
        const option = document.createElement('option');
        option.value = court.id;
        setText(option, court.playerIds.length ? (language === 'en' ? `${court.name} · ${4 - court.playerIds.length} spots left` : `${court.name} · เหลือ ${4 - court.playerIds.length} ที่`) : (language === 'en' ? `${court.name} · Available` : `${court.name} · ว่าง`));
        select.append(option);
      }
      if (!select.options.length) {
        const option = document.createElement('option');
        setText(option, 'ทุกสนามกำลังแข่ง');
        select.append(option);
      }
      const assign = node('button', 'btn assign-btn', 'จัดคนนี้ลงสนาม');
      assign.type = 'button';
      assign.disabled = !session.courts.some(court => court.playerIds.length < 4);
      assign.addEventListener('click', () => assignPlayer(session.id, player.id, select.value));
      assignment.append(select, assign);
      row.append(assignment);
      waitingList.append(row);
    }
    if (!waiting.length) waitingList.append(node('p', 'manager-empty', 'ไม่มีผู้เล่นเช็คอินรอคิว'));
    if (attendanceList) {
      setText(document.querySelector('#attendance-count'), `${checkedCount} / ${session.players.length} ${language === 'en' ? 'players' : 'คน'}`);
      for (const player of session.players) {
        const row = node('div', 'attendance-row');
        const identity = node('div', 'attendance-player');
        identity.append(rawNode('b', '', player.name));
        const skill = skillTag(player);
        if (skill) identity.append(skill);
        const levelEditor = node('form', 'player-level-editor');
        const levelPicker = levelSelect(player.level || 'BG', 'player-level-select');
        levelPicker.setAttribute('aria-label', language === 'en' ? `Set playing level for ${player.name}` : `ตั้งระดับมือให้ ${player.name}`);
        const saveLevel = node('button', 'btn player-level-save', 'บันทึกมือ');
        saveLevel.type = 'submit';
        levelEditor.append(levelPicker, saveLevel);
        levelEditor.addEventListener('submit', event => {
          event.preventDefault();
          updatePlayerLevel(session.id, player, levelPicker.value);
        });
        row.append(identity, levelEditor);
        attendanceList.append(row);
      }
    }
  }

  async function addCourt(event) {
    event.preventDefault();
    const input = document.querySelector('#court-name');
    if (!activeSessionId) return announce('เลือกก๊วนก่อนเพิ่มสนาม');
    if (input.value.trim().length < 2) return announce('ชื่อสนามต้องมีอย่างน้อย 2 ตัวอักษร');
    try {
      await api(`/api/events/${encodeURIComponent(activeSessionId)}/courts`, { method: 'POST', body: { name: input.value.trim() } });
      input.value = '';
      await refreshEvents();
      renderAll();
      announce('เพิ่มสนามแล้ว');
    } catch (error) { announce(error.message); }
  }

  async function deleteGroup() {
    const session = getSession(activeSessionId);
    if (!session || !canManage(session)) return announce('คุณไม่มีสิทธิ์ลบก๊วนนี้');
    const confirmed = window.confirm(language === 'en'
      ? `Delete “${session.title}”?\nThe player list, courts and queue for this game will also be deleted.`
      : `ต้องการลบก๊วน “${session.title}” ใช่ไหม?\nรายชื่อผู้เล่น สนาม และคิวของก๊วนนี้จะถูกลบด้วย`);
    if (!confirmed) return;
    try {
      await api(`/api/events/${encodeURIComponent(session.id)}/delete`, { method: 'POST', body: {} });
      await refreshApp();
      announce(language === 'en' ? `Deleted “${session.title}”` : `ลบก๊วน “${session.title}” แล้ว`);
    } catch (error) { announce(error.message); }
  }

  async function assignPlayer(eventId, playerId, courtId) {
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/assign`, { method: 'POST', body: { playerId, courtId } });
      await refreshEvents();
      renderAll();
      announce('จัดผู้เล่นลงสนามแล้ว');
    } catch (error) { announce(error.message); }
  }

  async function updatePlayerLevel(eventId, player, level) {
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/player-level`, {
        method: 'POST', body: { playerId: player.id, level }
      });
      await refreshApp();
      announce(language === 'en' ? `Updated ${player.name}’s level for this game` : `ปรับระดับมือของ ${player.name} สำหรับก๊วนนี้แล้ว`);
    } catch (error) { announce(error.message); }
  }

  async function removeCourtPlayer(eventId, player) {
    const prompt = language === 'en'
      ? `Move ${player.name} out of this game and send them to the end of the queue?`
      : `ย้าย ${player.name} ออกจากเกมและส่งกลับไปท้ายคิวใช่ไหม?`;
    if (player.status === 'playing' && !window.confirm(prompt)) return;
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/unassign`, { method: 'POST', body: { playerId: player.id } });
      await refreshApp();
      announce(language === 'en' ? `Moved ${player.name} to the end of the queue` : `ย้าย ${player.name} กลับไปท้ายคิวแล้ว`);
    } catch (error) { announce(error.message); }
  }

  async function assignNext(eventId, courtId) {
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/assign-next`, { method: 'POST', body: { courtId } });
      await refreshEvents();
      renderAll();
      announce('จัดคิวลงสนามแล้ว');
    } catch (error) { announce(error.message); }
  }

  async function finishGame(eventId, courtId) {
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/finish`, { method: 'POST', body: { courtId } });
      await refreshApp();
      announce('จบเกมแล้ว ผู้เล่นกลับไปต่อท้ายคิว');
    } catch (error) { announce(error.message); }
  }

  async function createSession(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    if (!data.getAll('days').length) return announce('เลือกวันเล่นอย่างน้อย 1 วัน');
    try {
      const result = await api('/api/events', { method: 'POST', body: {
        title: data.get('title'), venue: data.get('venue'), levels: data.getAll('levels'),
        days: data.getAll('days'), time: data.get('time'), fee: Number(data.get('fee')), capacity: Number(data.get('capacity'))
      } });
      activeSessionId = result.event.id;
      window.location.href = 'organizer.html';
    } catch (error) { announce(error.message); }
  }

  async function saveProfileForm(event) {
    event.preventDefault();
    const displayName = document.querySelector('#profile-nickname').value.trim();
    const level = document.querySelector('#profile-level').value;
    if (displayName.length < 2 || !LEVELS.has(level)) return announce('ตรวจชื่อที่แสดงและระดับมืออีกครั้ง');
    try {
      const result = await api('/api/profile', { method: 'POST', body: { displayName, level } });
      currentUser = result.user;
      renderAll();
      announce('บันทึกโปรไฟล์แล้ว');
    } catch (error) { announce(error.message); }
  }

  function renderProfile() {
    if (!document.querySelector('#profile-form')) return;
    const user = profile();
    document.querySelector('#profile-nickname').value = user.displayName;
    document.querySelector('#profile-level').value = user.level;
    setText(document.querySelector('#profile-games'), String(user.stats.gamesPlayed));
    setText(document.querySelector('#profile-checkins'), String(user.stats.checkedIns));
    setText(document.querySelector('#profile-groups'), String(user.stats.joinedGroups));
    setText(document.querySelector('#profile-skill-label'), user.level);
    setText(document.querySelector('#profile-welcome'), `สวัสดี ${user.displayName}`);
    setText(document.querySelector('#profile-handle'), `บัญชี @${user.username} · ${user.role === 'organizer' ? 'ผู้จัด' : 'ผู้เล่น'}`);
    renderOrganizerRequest();

    const groupSelect = document.querySelector('#profile-group-select');
    const joinButton = document.querySelector('#profile-join-button');
    if (groupSelect && joinButton) {
      const available = sessions.filter(session =>
        session.players.length < session.capacity && !session.players.some(player => player.id === user.id)
      );
      groupSelect.replaceChildren();
      if (!available.length) {
          const option = node('option', '', sessions.length ? 'ไม่มีก๊วนที่เปิดรับคน' : 'ยังไม่มีก๊วน');
        option.value = '';
        groupSelect.append(option);
        activeProfileSessionId = '';
      } else {
        for (const session of available) {
          const option = node('option', '', language === 'en' ? `${session.title} · ${formatDays(session.days)} · ${session.players.length}/${session.capacity} players` : `${session.title} · ${formatDays(session.days)} · ${session.players.length}/${session.capacity} คน`);
          option.value = session.id;
          groupSelect.append(option);
        }
        activeProfileSessionId = available.some(session => session.id === activeProfileSessionId)
          ? activeProfileSessionId
          : available[0].id;
        groupSelect.value = activeProfileSessionId;
      }
      groupSelect.disabled = !available.length;
      joinButton.disabled = !available.length;
    }
    const groupLabel = document.querySelector('#profile-group-label');
    if (groupLabel) setText(groupLabel, 'เลือกก๊วนที่ต้องการเข้าร่วม');
    if (joinButton) setText(joinButton, 'เข้าร่วมก๊วน ↗');
    const checkinLink = document.querySelector('#profile-checkin-link');
    if (checkinLink) setText(checkinLink, 'ไปเช็คอิน');
    const groupsLink = document.querySelector('#profile-groups-link');
    if (groupsLink) setText(groupsLink, 'ดูก๊วนทั้งหมด');
    const logoutButton = document.querySelector('#logout-button');
    if (logoutButton) setText(logoutButton, 'ออกจากระบบ');

    const queueSelect = document.querySelector('#profile-queue-select');
    if (queueSelect) {
      const joined = sessions.filter(session => session.players.some(player => player.id === user.id));
      queueSelect.replaceChildren();
      if (!joined.length) {
        const option = node('option', '', 'ยังไม่ได้ลงชื่อเข้าก๊วน');
        option.value = '';
        queueSelect.append(option);
        activeProfileQueueSessionId = '';
      } else {
        for (const session of joined) {
          const option = node('option', '', `${session.title} · ${formatDays(session.days)}`);
          option.value = session.id;
          queueSelect.append(option);
        }
        activeProfileQueueSessionId = joined.some(session => session.id === activeProfileQueueSessionId)
          ? activeProfileQueueSessionId
          : joined[0].id;
        queueSelect.value = activeProfileQueueSessionId;
      }
      queueSelect.disabled = !joined.length;
      renderProfileQueue(activeProfileQueueSessionId, user);
    }
  }

  function renderOrganizerRequest() {
    const status = document.querySelector('#organizer-request-status');
    const form = document.querySelector('#organizer-request-form');
    if (!status || !form || !currentUser) return;
    const message = currentUser.role === 'organizer'
      ? 'บัญชีนี้ได้รับสิทธิ์ผู้จัดแล้ว สามารถเข้าสู่ระบบผู้จัดได้'
      : organizerRequestStatus === 'pending'
        ? 'ส่งคำขอแล้ว รอผู้ดูแลตรวจสอบ'
        : 'ยังไม่ได้ส่งคำขอ กดปุ่มเพื่อส่งให้ผู้ดูแลตรวจสอบ';
    setText(status, message);
    form.hidden = currentUser.role === 'organizer' || organizerRequestStatus === 'pending';
  }

  async function submitOrganizerRequest(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    if (button) button.disabled = true;
    try {
      const result = await api('/api/organizer-request', { method: 'POST', body: {} });
      organizerRequestStatus = result.status;
      renderOrganizerRequest();
      announce('ส่งคำขอเป็นผู้จัดแล้ว');
    } catch (error) {
      announce(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  }

  function renderProfileQueue(sessionId, user = profile()) {
    const summary = document.querySelector('#profile-queue-summary');
    const intro = document.querySelector('#profile-queue-intro');
    const heading = document.querySelector('#profile-queue-heading');
    const label = document.querySelector('#profile-queue-label');
    if (!summary) return;
    if (heading) setText(heading, 'คิวของฉัน');
    if (intro) setText(intro, 'เลือกก๊วนที่ลงชื่อไว้ เพื่อดูสถานะและคิวลงสนาม');
    if (label) setText(label, 'เลือกก๊วน');
    summary.replaceChildren();

    const session = getSession(sessionId);
    const player = session?.players.find(item => item.id === user.id);
    if (!session || !player) {
      summary.append(node('p', 'manager-empty', 'เมื่อเข้าร่วมก๊วนแล้ว คิวของคุณจะแสดงที่นี่'));
      return;
    }

    const court = session.courts.find(item => item.id === player.courtId || item.playerIds.includes(player.id));
    const state = node('div', 'profile-queue-state');
    const number = node('strong', 'profile-queue-number');
    const details = node('div', 'profile-queue-details');
    let status = '';
    let detail = '';

    if (player.status === 'playing') {
      setText(number, 'LIVE');
      status = 'กำลังลงสนาม';
      detail = `${court ? court.name : (language === 'en' ? 'Organizer is setting up courts' : 'ผู้จัดกำลังจัดสนาม')}${player.teamSide ? ` · ${language === 'en' ? `Side ${player.teamSide}` : `ฝั่ง ${player.teamSide}`}` : ''}`;
    } else if (player.status === 'assigned') {
      setText(number, 'จัดแล้ว');
      status = 'ผู้จัดจัดคิวลงสนามให้แล้ว';
      detail = language === 'en'
        ? (court ? `${court.name} · Waiting for 4 players` : 'Waiting for the organizer to assign a court')
        : (court ? `${court.name} · รอผู้เล่นครบ 4 คน` : 'รอผู้จัดยืนยันสนาม');
    } else if (!player.checkedIn) {
      setText(number, `#${player.queueNo}`);
      status = 'ลำดับลงชื่อ';
      detail = 'เช็คอินเมื่อถึงสนาม เพื่อเข้าคิวรอจัดลงคอร์ท';
    } else {
      const waiting = waitingPlayers(session);
      const index = waiting.findIndex(item => item.id === player.id);
      const position = index + 1;
      const openSlots = session.courts.reduce((sum, item) => sum + Math.max(0, 4 - item.playerIds.length), 0);
      const courtCount = Math.max(1, session.courts.length);
      const turns = index < 0 ? 0 : index < openSlots ? 0 : Math.floor((index - openSlots) / (courtCount * 4)) + 1;
      setText(number, position > 0 ? `#${position}` : '…');
      status = position > 0 ? 'คิวรอของคุณ' : 'กำลังอัปเดตคิว';
      detail = !session.courts.length
        ? 'เช็คอินแล้ว · รอผู้จัดเพิ่มสนาม'
        : turns === 0
          ? `เช็คอินแล้ว · มีที่ว่าง ${openSlots} คนในสนาม`
          : `เช็คอินแล้ว · ประมาณ ${turns} รอบก่อนถึงคิว`;
    }

    details.append(node('strong', '', status), node('span', '', detail));
    state.append(number, details);
    summary.append(state);
  }

  function renderAll() {
    renderCards();
    renderSessionOptions();
    renderManager();
    renderCheckin();
    renderProfile();
  }

  async function submitRegister(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    try {
      await api('/api/register', { method: 'POST', body: {
        username: data.get('username'), displayName: data.get('displayName'),
        password: data.get('password'), level: data.get('level')
      } });
      window.location.href = 'groups.html';
    } catch (error) { announce(error.message); }
  }

  async function submitLogin(event, role) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    try {
      await api('/api/login', { method: 'POST', body: { username: data.get('username'), password: data.get('password'), role } });
      window.location.href = role === 'organizer' ? 'organizer.html' : 'groups.html';
    } catch (error) { announce(error.message); }
  }

  function setPlayerMode(mode) {
    const register = document.querySelector('#player-register-form');
    const login = document.querySelector('#player-login-form');
    if (!register || !login) return;
    register.hidden = mode !== 'register';
    login.hidden = mode !== 'login';
    document.querySelectorAll('[data-player-mode]').forEach(button => {
      const active = button.dataset.playerMode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
  }

  function mountOrganizerRequestPanel() {
    const template = document.querySelector('#organizer-request-template');
    const queue = document.querySelector('.profile-queue');
    if (!template || !queue) return;
    queue.before(template.content.cloneNode(true));
    translateStatic(document.querySelector('#organizer-request-panel'));
  }

  async function logout() {
    try {
      await api('/api/logout', { method: 'POST', body: {} });
      window.location.href = 'bad.html?mode=login#login-options';
    } catch (error) { announce(error.message); }
  }

  async function initialize() {
    const file = location.pathname.split('/').pop() || 'bad.html';
    if (file === 'bad.html') {
      try {
        await refreshUser();
        window.location.replace(currentUser.role === 'organizer' ? 'organizer.html' : 'groups.html');
      } catch { /* not signed in; keep the login and registration forms available */ }
      return;
    }
    try {
      await refreshApp();
      if (file === 'create.html' && currentUser?.role !== 'organizer') {
        window.location.replace('groups.html');
        return;
      }
      startLiveUpdates();
    } catch (error) {
      if (file === 'profile.html') {
        const profileContent = document.querySelector('.profile-wrap');
        const accessPanel = document.querySelector('#profile-access');
        const accessTitle = document.querySelector('#profile-access-title');
        const accessMessage = document.querySelector('#profile-access-message');
        const accessLink = document.querySelector('#profile-access-link');
        if (profileContent) profileContent.hidden = true;
        if (accessPanel) accessPanel.hidden = false;
        if (accessTitle) setText(accessTitle, error.status === 401 ? 'เข้าสู่ระบบเพื่อดูโปรไฟล์' : 'เปิดโปรไฟล์ไม่ได้');
        if (accessMessage) {
          setText(accessMessage, error.status === 401
            ? 'เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบด้วยบัญชีของคุณก่อน'
            : 'ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจว่าเซิร์ฟเวอร์กำลังทำงาน แล้วลองโหลดหน้านี้อีกครั้ง');
        }
        if (accessLink) setText(accessLink, error.status === 401 ? 'ไปหน้าเข้าสู่ระบบ ↗' : 'กลับไปหน้าเข้าสู่ระบบ ↗');
        return;
      }
      window.location.replace('bad.html?mode=login#login-options');
    }
  }

  mountOrganizerRequestPanel();
  document.querySelector('#organizer-request-form')?.addEventListener('submit', submitOrganizerRequest);
  document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => {
    document.querySelector('.filter.active')?.classList.remove('active');
    button.classList.add('active');
    currentFilter = button.dataset.filter;
    renderCards();
  }));
  document.querySelector('#create-form')?.addEventListener('submit', createSession);
  document.querySelector('#manage-session')?.addEventListener('change', event => {
    activeSessionId = event.currentTarget.value;
    renderManager();
  });
  document.querySelector('#add-court-form')?.addEventListener('submit', addCourt);
  document.querySelector('#delete-group-button')?.addEventListener('click', deleteGroup);
  document.querySelector('#checkin-form')?.addEventListener('submit', submitCheckin);
  document.querySelector('#add-guest-form')?.addEventListener('submit', addGuestAttendee);
  document.querySelector('#checkin-session')?.addEventListener('change', event => {
    activeCheckinSessionId = event.currentTarget.value;
    renderCheckin();
  });
  document.querySelector('#player-register-form')?.addEventListener('submit', submitRegister);
  document.querySelector('#player-login-form')?.addEventListener('submit', event => submitLogin(event, 'player'));
  document.querySelector('#login-organizer-form')?.addEventListener('submit', event => submitLogin(event, 'organizer'));
  document.querySelectorAll('[data-player-mode]').forEach(button => button.addEventListener('click', () => setPlayerMode(button.dataset.playerMode)));
  document.querySelector('#profile-form')?.addEventListener('submit', saveProfileForm);
  document.querySelector('#profile-group-select')?.addEventListener('change', event => {
    activeProfileSessionId = event.currentTarget.value;
  });
  document.querySelector('#profile-queue-select')?.addEventListener('change', event => {
    activeProfileQueueSessionId = event.currentTarget.value;
    renderProfileQueue(activeProfileQueueSessionId);
  });
  document.querySelector('#profile-join-button')?.addEventListener('click', () => {
    if (!activeProfileSessionId) return announce('ยังไม่มีก๊วนที่เปิดรับคนให้เลือก');
    joinSession(activeProfileSessionId);
  });
  document.querySelector('#logout-button')?.addEventListener('click', logout);
  const requestedPlayerMode = new URLSearchParams(location.search).get('mode');
  installLanguageControl();
  setPlayerMode(requestedPlayerMode === 'register' ? 'register' : 'login');
  initialize();
})();

