// server/mockDatabase.js

const users = {
  "user123": {
    name: "Sachin",
    searchHistory: [
      { claim: "heavy floods in jammu kashmir today?", status: "Under Verification", date: "2025-10-14" },
      { claim: "Was the Palghram attack a real historical event?", status: "False", date: "2025-10-14" },
    ]
  },
  "hackathon_judge": {
    name: "Dr. Sharma",
    searchHistory: [
      { claim: "Is TruthScope AI the winning project?", status: "True", date: "2025-10-14" },
    ]
  }
};

module.exports = users;