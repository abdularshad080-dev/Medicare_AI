-- AlterTable
ALTER TABLE `Notification` MODIFY `type` ENUM('UPCOMING', 'DUE', 'FOLLOW_UP', 'UNCONFIRMED', 'ESCALATION', 'MISSED', 'SNOOZED', 'DAILY_SUMMARY', 'INVITATION', 'PROPOSAL') NOT NULL;

-- AlterTable
ALTER TABLE `Patient` ADD COLUMN `escalateAfterMinutes` INTEGER NOT NULL DEFAULT 60,
    ADD COLUMN `followUpMinutes` INTEGER NOT NULL DEFAULT 15,
    ADD COLUMN `showMedicineInPush` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `MedicationProposal` (
    `id` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `proposedById` VARCHAR(191) NOT NULL,
    `targetMedicationId` VARCHAR(191) NULL,
    `type` ENUM('NEW_MEDICATION', 'CHANGE_SCHEDULE', 'CHANGE_STATUS') NOT NULL,
    `proposedData` JSON NOT NULL,
    `reason` TEXT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `reviewedById` VARCHAR(191) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `MedicationProposal_patientId_status_idx`(`patientId`, `status`),
    INDEX `MedicationProposal_proposedById_status_idx`(`proposedById`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MedicationProposal` ADD CONSTRAINT `MedicationProposal_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationProposal` ADD CONSTRAINT `MedicationProposal_proposedById_fkey` FOREIGN KEY (`proposedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationProposal` ADD CONSTRAINT `MedicationProposal_reviewedById_fkey` FOREIGN KEY (`reviewedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MedicationProposal` ADD CONSTRAINT `MedicationProposal_targetMedicationId_fkey` FOREIGN KEY (`targetMedicationId`) REFERENCES `Medication`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
