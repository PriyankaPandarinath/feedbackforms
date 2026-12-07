// Shared Major Project Batches / Teams Directory (IV Year • II Sem • Sections A & B)
(function (root) {
  const MAJOR_PROJECT_BATCHES = [
    // IV Year • II Sem • Section A (Batches 1 to 22)
    { batch: 1, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI', title: 'Studymate AI', guide: 'Mrs.V.INDRANI', lead: { id: '237Z1A6729', name: 'CHETLA AKSHITHA' }, members: [{ id: '237Z1A6759', name: 'KOLIPAKA RADHIKA' }, { id: '237Z1A6757', name: 'KANUGANTI RUSHIKESH' }] },
    { batch: 2, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'ROBOTICS,AI', title: 'Adhikari agentic AI', guide: 'P.SRINIVAS', lead: { id: '237Z1A6747', name: 'GUNDE THARUNI' }, members: [{ id: '237Z1A6746', name: 'GUNDAGANI HARIKA' }, { id: '237Z1A6733', name: 'DEVARSHETTI SAIVINITH' }] },
    { batch: 3, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI', title: 'Studymate AI', guide: 'Mrs.K.NANDHINI', lead: { id: '237Z1A6719', name: 'BODE MYTHRI' }, members: [{ id: '237Z1A6723', name: 'BUTTI VIKRANTH' }, { id: '237Z1A6736', name: 'ENGILI SAI TEJA' }] },
    { batch: 4, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI', title: 'Career AI', guide: 'Mrs.B.LAKSHMI', lead: { id: '237Z1A6701', name: 'ABHISHEK KUMAR' }, members: [{ id: '237Z1A6712', name: 'ARUKALI ASHOK KUMAR' }, { id: '237Z1A6756', name: 'KANKARAIAH' }] },
    { batch: 5, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'ANDROID', title: 'Paper Trial Academy', guide: 'Mrs.B.RAJANI', lead: { id: '237Z1A6758', name: 'KALVALA PREETHI REDDY' }, members: [{ id: '237Z1A6706', name: 'ANKUSH' }, { id: '237Z1A6748', name: 'GURRAM SIDDHARTHA' }] },
    { batch: 6, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'ML', title: 'Student Knowledge Evolution for future academic performances prediction', guide: 'Mrs.P.PRIYANKA', lead: { id: '237Z1A6743', name: 'GOURINENI ANUSHA' }, members: [{ id: '237Z1A6739', name: 'GANDHAMOJU VIKAS CHARY' }, { id: '237Z1A6710', name: 'ARE HARSHITH' }] },
    { batch: 7, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI', title: 'Studymate AI', guide: 'Mr.N.VINAY SAGAR', lead: { id: '237Z1A6744', name: 'GUDA ABHIJITH REDDY' }, members: [{ id: '237Z1A6731', name: 'DAGGULA SRIVASTHAV' }, { id: '237Z1A6724', name: 'C VIJAYENDRA' }] },
    { batch: 8, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'GEN AI,DATA SCIENCE ANALYTICS', title: 'Urban flood and waterlogging risk prediction', guide: 'Mrs.G.SRI RAMYA', lead: { id: '237Z1A6765', name: 'LINGAMPELLY DHATHRIKA' }, members: [{ id: '237Z1A6702', name: 'ADAPA BHANU PAVITHRA' }, { id: '237Z1A6728', name: 'CHEPURI ABHIRAM' }] },
    { batch: 9, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI,DL,OPEN CV', title: 'AI-Powered multi agents financial intelligences system', guide: 'Mrs.T.SPOORTHI REDDY', lead: { id: '237Z1A6717', name: 'BILLA SHASHANTH' }, members: [{ id: '237Z1A6768', name: 'MEDABOYINA SHIVA' }, { id: '237Z1A6703', name: 'ALETI SHIVA KUMAR' }] },
    { batch: 10, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'ML,CYBERSECURITY', title: 'Phishing website fectection error using ML', guide: 'Mr.MANOJ KUMAR', lead: { id: '237Z1A6751', name: 'JATOTH NAGESH' }, members: [{ id: '237Z1A6740', name: 'GARIMIDI PRATHAP' }, { id: '237Z1A6720', name: 'BOINI AKASH' }, { id: '237Z1A6707', name: 'ANNALDAS VIVEK' }] },
    { batch: 11, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'DATA SCIENCE,AI', title: 'Customer churn prediction system', guide: 'Mrs.M.POOJA', lead: { id: '237Z1A6730', name: 'CHINTAKINDI MOUNIKA' }, members: [{ id: '237Z1A6738', name: 'GAJULA PREETHI' }, { id: '237Z1A6705', name: 'AMARACHINTHA SANDHYA' }] },
    { batch: 12, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'DATA SCIENCE', title: 'AI-power telugu voice based farm expense management system', guide: 'Mrs.N.NETRA', lead: { id: '237Z1A6752', name: 'JULURI SARWANI' }, members: [{ id: '237Z1A6753', name: 'JUTTU VARSHITA' }, { id: '237Z1A6762', name: 'KUKUTAPU SAI RAM' }] },
    { batch: 13, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'SOFTWARE ENGINEERING & AI', title: 'Intelligent crash detection and reporting system', guide: 'Mrs.D.SRIVANI', lead: { id: '237Z1A6749', name: 'JAGARAPU HARIKA' }, members: [{ id: '237Z1A6761', name: 'KONTHAM DINESH' }, { id: '237Z1A6709', name: 'ARAGONDA KARTHIK' }] },
    { batch: 14, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'ML,NEURAL NETWORKS', title: 'AI-based IOT devices real time anomalony detection', guide: 'Mrs.G.JYOTHI', lead: { id: '237Z1A6754', name: 'K PRIYANKA' }, members: [{ id: '237Z1A6732', name: 'DANAM HARI KEERTHANA' }, { id: '237Z1A6760', name: 'KOLUPULA DEEKSHITHA' }] },
    { batch: 15, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'NLP,AGENTIC AI', title: 'AURA', guide: 'Mrs.P.PRIYANKA', lead: { id: '237Z1A6767', name: 'MARAM ROHITH REDDY' }, members: [{ id: '237Z1A6721', name: 'BOLISHETTI PAVAN' }, { id: '237Z1A6766', name: 'MADASU HITHAISHI VARDAN' }] },
    { batch: 16, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'NEROSYNCE AI', title: '', guide: 'Mrs.S.SANDHYARANI', lead: { id: '237Z1A6763', name: 'LANGARI SATWIKA' }, members: [{ id: '237Z1A6745', name: 'GUNDA SOUMYA' }, { id: '237Z1A6704', name: 'ALLI SANJAY VARDHAN REDDY' }] },
    { batch: 17, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'NLP & DL', title: 'Real time public safely event detection', guide: 'Ms.N.SUJANA', lead: { id: '237Z1A6713', name: 'AVULA PRANATHI' }, members: [{ id: '237Z1A6727', name: 'CHAPPALA RAJESH' }, { id: '237Z1A6716', name: 'BEGARI POOJITHA' }] },
    { batch: 18, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI & ML', title: 'AI accident detection', guide: 'Mr.R.LAVANYA', lead: { id: '237Z1A6722', name: 'BOMMAGOUNI ANSHU' }, members: [{ id: '237Z1A6737', name: 'ETIKALA AKASH' }, { id: '237Z1A6764', name: 'LINGALA SAHITHI' }] },
    { batch: 19, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI', title: 'IT incident severity prediction system', guide: 'Mrs.G.SRIRAMYA', lead: { id: '237Z1A6734', name: 'DIVYA DASARI' }, members: [{ id: '237Z1A6725', name: 'CHAGANTI MANEESH' }, { id: '237Z1A6726', name: 'CHALLA ANVESH' }] },
    { batch: 20, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'FULL STACK WEB DEVELOPMENT', title: 'Smart food donation platform', guide: 'Mrs.B.RAJANI', lead: { id: '237Z1A6769', name: 'MIRIYANAM KRUTHIKA' }, members: [{ id: '237Z1A6718', name: 'BISSA GOPI' }, { id: '237Z1A6735', name: 'EDARA PRATHEEK' }] },
    { batch: 21, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI&ML', title: 'AI perms and condition analyzeer', guide: 'Mrs.D.ARUNDATHI', lead: { id: '237Z1A6741', name: 'GARREPALLY LAXMI PRASANNA' }, members: [{ id: '237Z1A6742', name: 'GOURAVELLY MAHITHA' }, { id: '237Z1A6715', name: 'BANDELA BHARGAVI' }] },
    { batch: 22, year: 'Year IV yr', semester: 'Sem II', section: 'Section A', domain: 'AI&ML', title: 'Personal AI', guide: 'Mr.N.VINAY SAGAR', lead: { id: '237Z1A6750', name: 'JAKKULA NAVEENKUMAR' }, members: [{ id: '237Z1A6708', name: 'APPIDI ASHOK REDDY' }, { id: '237Z1A6714', name: 'BALIVADA SAI KIRAN' }] },
    // IV Year • II Sem • Section B (Batches 23 to 44)
    { batch: 23, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Data Science & Gen AI', title: 'Data science and gen AI powered', guide: 'Mr.R.LAVANYA', lead: { id: '237Z1A67C1', name: 'VUDUTHALA VYSHNAVI GOUD' }, members: [{ id: '237Z1A67A5', name: 'SHANIGARAM VEENA' }, { id: '237Z1A67B7', name: 'VELPULA SHIVA KRISHNA' }] },
    { batch: 24, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Full Stack Web Development', title: 'Full stack web development report', guide: 'P.SRINIVAS', lead: { id: '237Z1A67A8', name: 'SURVI PRANAVI' }, members: [{ id: '237Z1A67C0', name: 'VONTELA ARCHANA' }, { id: '247Z5A6704', name: 'KOTHAPETA DINAKAR' }] },
    { batch: 25, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'IIoT & Cyber Physical Systems', title: 'Industrial Internet of things (IIOT) & Cyber physical', guide: 'Mrs.V.INDRANI', lead: { id: '237Z1A6783', name: 'PASUPUNURU JEEVAN' }, members: [{ id: '237Z1A6775', name: 'MUCHHAPOTHULA HEMANTH' }, { id: '237Z1A6778', name: 'NARAPAKA SAI' }] },
    { batch: 26, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'AI & Web Development', title: 'Ai and web development ai powered smart', guide: 'Mrs.B.LAKSHMI', lead: { id: '237Z1A6794', name: 'RAMADUGU SRIHITHA' }, members: [{ id: '237Z1A67C9', name: 'KARNATI THANVIK KUMAR' }, { id: '237Z1A6792', name: 'RAAVI VANI SRI DEVI' }] },
    { batch: 27, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Enterprise Systems', title: 'Titan os enterprise supply chain operating system', guide: 'Mrs.N.NETRA', lead: { id: '247Z5A6710', name: 'SHIVA PATEL' }, members: [{ id: '247Z5A6711', name: 'UMMEDA PHANEENDRA' }, { id: '247Z5A6707', name: 'RACHAMALLA SATHWIK' }] },
    { batch: 28, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Gen AI & Web Development', title: 'Gen ai and web development', guide: 'Mrs.G.SRI RAMYA', lead: { id: '237Z1A67C2', name: 'VUJJINI RAMYA' }, members: [{ id: '237Z1A6791', name: 'R NEHARIKA REDDY' }, { id: '237Z1A67C4', name: 'YALABAKA HARSHA VARDHAN' }] },
    { batch: 29, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Software Engineering', title: 'software engineering development opsflow', guide: 'Mrs.M.POOJA', lead: { id: '237Z1A6788', name: 'PINGALA SRI VARSHINI' }, members: [{ id: '237Z1A6785', name: 'PEDIREDLA AKHUL SRI SAI NA' }, { id: '237Z1A67C8', name: 'BELLALA ESHWA PRASAD' }] },
    { batch: 30, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Web Development Full Stack', title: 'web development full stack shramsetu', guide: 'Mrs.P.PRIYANKA', lead: { id: '237Z1A6773', name: 'MOLUGU MANIROOP' }, members: [{ id: '237Z1A6770', name: 'MOGILLA VAMSHI' }, { id: '247Z5A6706', name: 'PARVATHAGIRI SRISHANTH' }] },
    { batch: 31, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Data Analytics', title: 'data analytics supplychain logistics intelligence', guide: 'Mr.MANOJ KUMAR', lead: { id: '237Z1A6771', name: 'MOHAMMAD AZHAR' }, members: [{ id: '237Z1A6776', name: 'NAGAM ABHINAV' }, { id: '237Z1A6782', name: 'PARRE SUMANTH' }] },
    { batch: 32, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'ML & Web Development (RAG)', title: 'ML, web development RAG', guide: 'Mrs.K.NANDHINI', lead: { id: '237Z1A67B6', name: 'VEERAMALLU KARTHIKEYA' }, members: [{ id: '247Z5A6703', name: 'GOROJU SAI NITHIN' }, { id: '237Z1A6798', name: 'SAI SATVIK MANDALAPU' }] },
    { batch: 33, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'AI & Predictive Analysis', title: 'AI and pridictive analysis ai health risk prediction', guide: 'Mrs.T.SPOORTHI REDDY', lead: { id: '237Z1A6790', name: 'PUTTA MEENA MYTHILI' }, members: [{ id: '237Z1A6786', name: 'PENCHIKALA MANUSREE' }, { id: '237Z1A67A4', name: 'SHAIK RESHMA' }] },
    { batch: 34, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'AI & Analytics', title: 'AI powered college placement analytics platform', guide: 'Mrs.V.INDRANI', lead: { id: '237Z1A67B9', name: 'VENNU VARUN' }, members: [{ id: '237Z1A67B5', name: 'URUMADLA RESHMITHA' }, { id: '237Z1A67B0', name: 'TANNEERU JATHIN' }] },
    { batch: 35, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Web Development & ML', title: 'Web development ML, integrated ai', guide: 'Ms.N.SUJANA', lead: { id: '237Z1A67A3', name: 'SHAIK FAZIL' }, members: [{ id: '247Z5A6701', name: 'ALGOI SAI SANGAMESHWAR' }, { id: '237Z1A6779', name: 'NIMMALA SRIKAR REDDY' }, { id: '237Z1A67A1', name: 'SARA BHANU PRASAD' }] },
    { batch: 36, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Web Development & AI', title: 'Web development snapcrew ai enabled creator', guide: 'Mrs.G.JYOTHI', lead: { id: '237Z1A67B1', name: 'THADURI VINAY' }, members: [{ id: '237Z1A67B3', name: 'THATIKAYALA VENKATESH' }, { id: '237Z1A6780', name: 'NUKALA LAXMI NARSIMHA REDDY' }] },
    { batch: 37, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Deep Learning', title: 'Federated explainable deeplearning for crop', guide: 'Mrs.B.RAJANI', lead: { id: '237Z1A67C5', name: 'YERABELLY SHAMITHA' }, members: [{ id: '237Z1A67A6', name: 'SINDHE ANJANI DIXITHA' }, { id: '237Z1A67C7', name: 'SEELAM HARSHITHA REDDY' }] },
    { batch: 38, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Web Development', title: 'Web development bus management', guide: 'Mrs.T.SPOORTHI REDDY', lead: { id: '247Z5A6702', name: 'GANGADHARI HARSHITHA' }, members: [{ id: '247Z5A6705', name: 'PADEPU PAVANI' }, { id: '247Z5A6709', name: 'SEPURI RAHUL' }] },
    { batch: 39, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Quantum Computing & Image Processing', title: 'Quantum bilinear interpolation for image upscaling', guide: 'Mrs.S.SANDHYARANI', lead: { id: '237Z1A6796', name: 'REPALLE SAI AMAN' }, members: [{ id: '237Z1A67C3', name: 'VULUPALA AJAYKUMAR REDDY' }, { id: '237Z1A6795', name: 'RATHOD KARTHIK' }] },
    { batch: 40, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Smart Systems / AI', title: 'A Smart government notification', guide: 'Mr.N.VINAY SAGAR', lead: { id: '237Z1A67C6', name: 'YERRAJANNA ACHUTH' }, members: [{ id: '237Z1A67A7', name: 'SINGIREDDY ARAVIND' }, { id: '237Z1A67A2', name: 'SHAIK ABDHUL SAMEER' }, { id: '237Z1A67B8', name: 'VEMULA LOUKITH' }] },
    { batch: 41, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'AI & Web Platform', title: 'Probleam bank Ai- an intelligence web platform', guide: 'Mrs.D.ARUNDATHI', lead: { id: '237Z1A6772', name: 'MOHAMMED SIRAJ' }, members: [{ id: '237Z1A6789', name: 'PULIGILLA VINAY' }, { id: '247Z5A6708', name: 'RAVULA MADHU' }] },
    { batch: 42, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: '', title: '', guide: 'Mrs.D.SRIVANI', lead: { id: '237Z1A6799', name: 'SAMMETA SAHITI' }, members: [{ id: '237Z1A6781', name: 'ODETI MANASWI' }, { id: '237Z1A67A0', name: 'SANDIREDDY SATHWIK REDDY' }] },
    { batch: 43, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Robotics & AI', title: 'Robotice and artificial intelligent', guide: 'P.SRINIVAS', lead: { id: '237Z1A6774', name: 'MUCCHU KAVITHA' }, members: [{ id: '237Z1A6777', name: 'NAINI SUSHMA' }, { id: '237Z1A6787', name: 'PENDYALA SINDHUJA' }] },
    { batch: 44, year: 'Year IV yr', semester: 'Sem II', section: 'Section B', domain: 'Web Development & AI', title: 'web development smartclass AI', guide: 'Mr.MANOJ KUMAR', lead: { id: '237Z1A67B4', name: 'UDAYAGIRI BHANU ASHMITH' }, members: [{ id: '237Z1A67B2', name: 'THAKKURI SHIVA KUMAR' }, { id: '237Z1A6793', name: 'RAGANNAGARI DEEPIKA' }] }
  ];

  function buildMajorLeadUser(entry) {
    if (!entry || !entry.lead) return null;
    const parts = String(entry.lead.name || '').trim().split(/\s+/).filter(Boolean);
    const avatar = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : String(entry.lead.name || 'TL').slice(0, 2).toUpperCase();
    return {
      id: entry.lead.id,
      username: entry.lead.id,
      name: entry.lead.name,
      role: 'lead',
      batchNumber: String(entry.batch),
      section: entry.section || 'Section A',
      domain: entry.domain || '',
      guide: entry.guide || '',
      projectTitle: entry.title || '',
      roleTitle: `Major Project Team Lead • Batch ${entry.batch} (${entry.section})`,
      department: 'Department of CSE-Data Science',
      email: '',
      avatar,
      avatarBg: 'linear-gradient(135deg, #ec4899, #8b5cf6)',
      roleBadgeClass: 'role-student',
      badgeText: `Team Lead • Batch ${entry.batch}`,
      allowedTabs: ['major-portal', 'vault'],
      defaultTab: 'major-portal',
      welcomeSub: `Batch ${entry.batch} (${entry.section}) — ${entry.title || entry.domain || 'Major Project Portal'}`
    };
  }

  function authenticateMajorLead(username, password) {
    const cleanRoll = String(username || '').trim().toUpperCase();
    const cleanPass = String(password || '').trim();
    if (!cleanRoll) return { status: 'not_found' };

    for (const entry of MAJOR_PROJECT_BATCHES) {
      if (entry.lead && entry.lead.id.toUpperCase() === cleanRoll) {
        // Default password for Team Leads is their own Roll Number
        if (cleanPass && cleanPass.toUpperCase() === entry.lead.id.toUpperCase()) {
          return { status: 'authenticated', user: buildMajorLeadUser(entry), batch: entry };
        }
        return {
          status: 'wrong_password',
          batch: entry,
          error: `Incorrect password for Team Lead ${entry.lead.name} (${entry.lead.id}). Default password is your Roll Number (${entry.lead.id}).`
        };
      }
      const memberHit = (entry.members || []).find(m => m.id.toUpperCase() === cleanRoll);
      if (memberHit) {
        return {
          status: 'member_blocked',
          batch: entry,
          member: memberHit,
          error: `Access Denied: Only Major Project Team Leads can log in. ${memberHit.name} (${memberHit.id}) is a team member of Batch ${entry.batch}. Please sign in using Team Lead ${entry.lead.name} (${entry.lead.id}).`
        };
      }
    }
    return { status: 'not_found' };
  }

  const exported = {
    MAJOR_PROJECT_BATCHES,
    buildMajorLeadUser,
    authenticateMajorLead
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  if (root) {
    root.MAJOR_PROJECT_BATCHES = MAJOR_PROJECT_BATCHES;
    root.buildMajorLeadUser = buildMajorLeadUser;
    root.authenticateMajorLead = authenticateMajorLead;
  }
})(typeof window !== 'undefined' ? window : globalThis);
