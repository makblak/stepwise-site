// Ask the Actuary subjects: the 25 HSC courses with the most students (UAC 2025 candidature).
// One list for the page and the server (the server requires this file directly).
// status: "tested" = passed its question bank through the real API and a person who has done the course
//   signed off; "early" = open as Early access (passed the automatic bar, human check pending);
//   "soon" = closed until it passes. live = open to students (tested or early).
// Set TUTOR_ALL_SUBJECTS=true in Netlify to open every subject for testing.
// kind decides the tutor's extra rules:
//   maths: worked solutions; science: calculations plus extended responses;
//   written: essays and extended responses; major: courses with a major work marked by NESA.
(function (root) {
  const SUBJECTS = [
    { id: "english-standard", label: "English Standard", group: "English", kind: "written", status: "early" },
    { id: "english-advanced", label: "English Advanced", group: "English", kind: "written", status: "early" },
    { id: "mathematics-standard-2", label: "Mathematics Standard 2", group: "Mathematics", kind: "maths", status: "early" },
    { id: "mathematics-advanced", label: "Mathematics Advanced", group: "Mathematics", kind: "maths", status: "early" },
    { id: "mathematics-extension-1", label: "Mathematics Extension 1", group: "Mathematics", kind: "maths", status: "early" },
    { id: "mathematics-extension-2", label: "Mathematics Extension 2", group: "Mathematics", kind: "maths", status: "early" },
    { id: "biology", label: "Biology", group: "Science", kind: "science", status: "early" },
    { id: "chemistry", label: "Chemistry", group: "Science", kind: "science", status: "early" },
    { id: "physics", label: "Physics", group: "Science", kind: "science", status: "early" },
    { id: "business-studies", label: "Business Studies", group: "Human society", kind: "written", status: "early" },
    { id: "economics", label: "Economics", group: "Human society", kind: "written", status: "early" },
    { id: "legal-studies", label: "Legal Studies", group: "Human society", kind: "written", status: "early" },
    { id: "modern-history", label: "Modern History", group: "Human society", kind: "written", status: "early" },
    { id: "ancient-history", label: "Ancient History", group: "Human society", kind: "written", status: "early" },
    { id: "geography", label: "Geography", group: "Human society", kind: "written", status: "early" },
    { id: "studies-of-religion-1", label: "Studies of Religion I", group: "Human society", kind: "written", status: "early" },
    { id: "studies-of-religion-2", label: "Studies of Religion II", group: "Human society", kind: "written", status: "early" },
    { id: "society-and-culture", label: "Society and Culture", group: "Human society", kind: "major", status: "early" },
    { id: "pdhpe", label: "Health and Movement Science (PDHPE)", group: "Health and wellbeing", kind: "written", status: "early" },
    { id: "community-and-family-studies", label: "Community and Family Studies", group: "Health and wellbeing", kind: "written", status: "early" },
    { id: "food-technology", label: "Food Technology", group: "Health and wellbeing", kind: "written", status: "early" },
    { id: "visual-arts", label: "Visual Arts", group: "Creative arts and technology", kind: "major", status: "early" },
    { id: "music-1", label: "Music 1", group: "Creative arts and technology", kind: "major", status: "early" },
    { id: "industrial-technology", label: "Industrial Technology", group: "Creative arts and technology", kind: "major", status: "early" },
    { id: "design-and-technology", label: "Design and Technology", group: "Creative arts and technology", kind: "major", status: "early" },
  ];
  for (const s of SUBJECTS) s.live = s.status !== "soon";
  // Planner course names that differ from the tutor's labels, so a student's own subjects can be listed first.
  const FROM_PLANNER = { "PDH&PE": "pdhpe", "PDHPE": "pdhpe", "Health and Movement Science": "pdhpe", "Health & Movement Science": "pdhpe", "Community & Family Studies": "community-and-family-studies", "Society & Culture": "society-and-culture", "Design & Technology": "design-and-technology" };
  const byId = Object.fromEntries(SUBJECTS.map(s => [s.id, s]));
  const fromCourse = name => FROM_PLANNER[name] || (SUBJECTS.find(s => s.label === name) || {}).id || null;
  const api = { SUBJECTS, byId, fromCourse };
  root.STEPWISE_TUTOR_SUBJECTS = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
