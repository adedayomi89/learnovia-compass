/*
  EXEMPLAR: subject registry and review status
  ------------------------------------------------------------
  SUBJECTS
    One entry per OSSD course code. "name" and "group" are used by the home screen filter.
    "catNames" overrides a category's display name for that course. In Ontario science the
    second category is "Thinking and Investigation"; in the other subjects it is "Thinking".

  REVIEWS
    Every pack shows "Course teacher verified". To also record who checked a pack (shown when a
    student hovers the label), add a line such as:
      "sph4u-lab-momentum": { by: "Mr. A. Okafor", date: "Dec 2026" },
    Packs not listed still show the label, with "Checked by the course teacher" on hover.
*/
window.EXEMPLAR_SUBJECTS = {
  SCH4U: { name: "Chemistry", group: "Science", catNames: { T: "Thinking and Investigation" } },
  SBI4U: { name: "Biology", group: "Science", catNames: { T: "Thinking and Investigation" } },
  SPH4U: { name: "Physics", group: "Science", catNames: { T: "Thinking and Investigation" } },
  MHF4U: { name: "Advanced Functions", group: "Mathematics" },
  MCV4U: { name: "Calculus and Vectors", group: "Mathematics" },
  ENG4U: { name: "English", group: "English" },
  CHY4U: { name: "World History", group: "Humanities" },
  CPW4U: { name: "Politics", group: "Humanities" },
  CIA4U: { name: "Economics", group: "Humanities" },
  BOH4M: { name: "Business Leadership", group: "Business" },
  BBB4M: { name: "International Business", group: "Business" }
};

window.EXEMPLAR_REVIEWS = {
  // "task-id": { by: "Reviewer name", date: "Mon YYYY" }
};
