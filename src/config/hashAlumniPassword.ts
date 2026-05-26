// import bcrypt from "bcryptjs";
// import db from "./database";
// import { setupMaster } from "node:cluster";

// const run = async () => {
//   try {
//     const [rows]: any = await db.query("SELECT id_alumni, password FROM alumni");

//     for (const user of rows) {
//       if (!user.password.startsWith("$2")) {
//         const hashedPassword = await bcrypt.hash(user.password, 10);

//         await db.query(
//           "UPDATE alumni SET password = ? WHERE id_alumni = ?",
//           [hashedPassword, user.id_alumni]
//         );

//         console.log("Password di-hash:", user.id_alumni);
//       }
//     }

//     console.log("Semua password alumni sudah di-hash");
//     process.exit();
//   } catch (error) {
//     console.error("Error:", error);
//   }
// };

// run();

// // cara jalanin biar pw alumnihash semua 
// // npx ts-node src/config/hashAlumniPassword.ts