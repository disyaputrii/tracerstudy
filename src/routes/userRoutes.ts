import express from "express";
import { getUsers, createUser, deleteUser, updateUser, getUserById } from "../controllers/userController";
import { authenticateToken, isAdmin } from "../middleware/auth";

const router = express.Router();

router.get("/users", authenticateToken, isAdmin, getUsers);
router.get("/users/:role/:id", authenticateToken, isAdmin, getUserById);
router.post("/users", authenticateToken, isAdmin, createUser);
router.delete("/users/:role/:id", authenticateToken, isAdmin, deleteUser);
router.put("/users/:role/:id", authenticateToken, isAdmin, updateUser);

export default router;  
