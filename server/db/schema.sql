-- Run on a fresh database.
CREATE DATABASE cadence;
USE cadence;

CREATE TABLE `USER` (
  `UserID` INT NOT NULL AUTO_INCREMENT,
  `Username` VARCHAR(80) NOT NULL,
  `Password_Hash` VARCHAR(255) NOT NULL,
  `Birth_Date` DATE NOT NULL,
  PRIMARY KEY (`UserID`),
  UNIQUE (Username),
  CHECK (TRIM(Username) <> ''),
  CHECK (TRIM(Password_Hash) <> '')
);

CREATE TABLE `ADMIN` (
  `UserID` INT NOT NULL,
  `AdminID` INT NOT NULL AUTO_INCREMENT,
  PRIMARY KEY (`UserID`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  UNIQUE (AdminID)
);

CREATE TABLE `EXERCISE` (
  `ExerciseID` INT NOT NULL AUTO_INCREMENT,
  `Name` VARCHAR(120) NOT NULL,
  `Description` TEXT NOT NULL,
  PRIMARY KEY (`ExerciseID`),
  CHECK (TRIM(Name) <> '')
);

CREATE TABLE `WORKOUT` (
  `WorkoutID` INT NOT NULL AUTO_INCREMENT,
  `UserID` INT NOT NULL,
  `Name` VARCHAR(120) NOT NULL,
  `Description` TEXT NOT NULL,
  PRIMARY KEY (`WorkoutID`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  CHECK (TRIM(Name) <> '')
);

CREATE TABLE `WORKOUT_CONTAINER` (
  `ContainerID` INT NOT NULL AUTO_INCREMENT,
  `Calendar_Color` VARCHAR(32) NOT NULL,
  PRIMARY KEY (`ContainerID`)
);

CREATE TABLE `CARDIO_WORKOUT` (
  `WorkoutID` INT NOT NULL,
  `Type` VARCHAR(60) NOT NULL,
  `TargetDuration` DECIMAL(9,2) NOT NULL,
  `ExerciseID` INT NOT NULL,
  PRIMARY KEY (`WorkoutID`),
  FOREIGN KEY (`WorkoutID`) REFERENCES `WORKOUT` (`WorkoutID`),
  FOREIGN KEY (`ExerciseID`) REFERENCES `EXERCISE` (`ExerciseID`),
  CHECK (TargetDuration>0)
);

CREATE TABLE `STRENGTH_WORKOUT` (
  `WorkoutID` INT NOT NULL,
  `ExerciseID` INT NOT NULL,
  PRIMARY KEY (`WorkoutID`),
  FOREIGN KEY (`WorkoutID`) REFERENCES `WORKOUT` (`WorkoutID`),
  FOREIGN KEY (`ExerciseID`) REFERENCES `EXERCISE` (`ExerciseID`)
);

CREATE TABLE `PLANNED_SET` (
  `WorkoutID` INT NOT NULL,
  `SetNumber` INT NOT NULL,
  `TargetReps` INT NOT NULL,
  `TargetWeight` DECIMAL(9,2) NOT NULL,
  PRIMARY KEY (`WorkoutID`,`SetNumber`),
  FOREIGN KEY (`WorkoutID`) REFERENCES `STRENGTH_WORKOUT` (`WorkoutID`),
  CHECK (SetNumber>0),
  CHECK (TargetReps>0),
  CHECK (TargetWeight>=0)
);

CREATE TABLE `TRAINING_PERIOD` (
  `UserID` INT NOT NULL,
  `PeriodNumber` INT NOT NULL,
  `StartDate` DATE NOT NULL,
  `EndDate` DATE NOT NULL,
  `Calendar_Color` VARCHAR(32) NOT NULL,
  `ParentPeriodOwnerUserID` INT,
  `ParentPeriodNumber` INT,
  `Name` VARCHAR(120) NOT NULL,
  PRIMARY KEY (`UserID`,`PeriodNumber`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  FOREIGN KEY (`ParentPeriodOwnerUserID`,`ParentPeriodNumber`) REFERENCES `TRAINING_PERIOD` (`UserID`,`PeriodNumber`),
  CHECK ((`ParentPeriodOwnerUserID` IS NULL AND `ParentPeriodNumber` IS NULL) OR (`ParentPeriodOwnerUserID` IS NOT NULL AND `ParentPeriodNumber` IS NOT NULL)),
  CHECK (StartDate <= EndDate),
  CHECK (ParentPeriodOwnerUserID IS NULL OR ParentPeriodOwnerUserID = UserID),
  CHECK (TRIM(Name) <> '')
);

CREATE TABLE `WORKOUT_TEMPLATE` (
  `UserID` INT NOT NULL,
  `TemplateNumber` INT NOT NULL,
  `ContainerID` INT NOT NULL,
  `Name` VARCHAR(120) NOT NULL,
  `ArchivedAt` DATETIME,
  PRIMARY KEY (`UserID`,`TemplateNumber`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  FOREIGN KEY (`ContainerID`) REFERENCES `WORKOUT_CONTAINER` (`ContainerID`),
  UNIQUE (ContainerID),
  CHECK (TRIM(Name) <> '')
);

CREATE TABLE `WORKOUT_SESSION` (
  `UserID` INT NOT NULL,
  `SessionNumber` INT NOT NULL,
  `ContainerID` INT NOT NULL,
  `Date` DATE NOT NULL,
  `Name` VARCHAR(120) NOT NULL,
  `Start_Time` TIME,
  `End_Time` TIME,
  `Is_Completed` BOOLEAN NOT NULL,
  `PeriodOwnerUserID` INT,
  `PeriodNumber` INT,
  PRIMARY KEY (`UserID`,`SessionNumber`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  FOREIGN KEY (`ContainerID`) REFERENCES `WORKOUT_CONTAINER` (`ContainerID`) ON DELETE CASCADE,
  FOREIGN KEY (`PeriodOwnerUserID`,`PeriodNumber`) REFERENCES `TRAINING_PERIOD` (`UserID`,`PeriodNumber`),
  CHECK ((`PeriodOwnerUserID` IS NULL AND `PeriodNumber` IS NULL) OR (`PeriodOwnerUserID` IS NOT NULL AND `PeriodNumber` IS NOT NULL)),
  UNIQUE (ContainerID),
  CHECK (Is_Completed IN (0,1)),
  CHECK ((Start_Time IS NULL AND End_Time IS NULL) OR (Start_Time IS NOT NULL AND End_Time IS NOT NULL)),
  CHECK (PeriodOwnerUserID IS NULL OR PeriodOwnerUserID = UserID),
  CHECK (Start_Time IS NULL OR (Start_Time >= '00:00:00' AND End_Time < '24:00:00' AND Start_Time < End_Time))
);

CREATE TABLE `CONTAINS` (
  `ContainerID` INT NOT NULL,
  `WorkoutID` INT NOT NULL,
  `WorkoutOrder` INT NOT NULL,
  PRIMARY KEY (`ContainerID`,`WorkoutID`),
  FOREIGN KEY (`ContainerID`) REFERENCES `WORKOUT_CONTAINER` (`ContainerID`) ON DELETE CASCADE,
  FOREIGN KEY (`WorkoutID`) REFERENCES `WORKOUT` (`WorkoutID`),
  UNIQUE (ContainerID,WorkoutOrder),
  CHECK (WorkoutOrder>0)
);

CREATE TABLE `USES` (
  `SessionOwnerUserID` INT NOT NULL,
  `SessionNumber` INT NOT NULL,
  `TemplateOwnerUserID` INT NOT NULL,
  `TemplateNumber` INT NOT NULL,
  `TemplateOrder` INT NOT NULL,
  PRIMARY KEY (`SessionOwnerUserID`,`SessionNumber`,`TemplateOwnerUserID`,`TemplateNumber`),
  FOREIGN KEY (`SessionOwnerUserID`,`SessionNumber`) REFERENCES `WORKOUT_SESSION` (`UserID`,`SessionNumber`) ON DELETE CASCADE,
  FOREIGN KEY (`TemplateOwnerUserID`,`TemplateNumber`) REFERENCES `WORKOUT_TEMPLATE` (`UserID`,`TemplateNumber`),
  UNIQUE (SessionOwnerUserID,SessionNumber,TemplateOrder),
  CHECK (TemplateOrder>0),
  CHECK (SessionOwnerUserID = TemplateOwnerUserID)
);

CREATE TABLE `SOCIAL_POST` (
  `UserID` INT NOT NULL,
  `PostNumber` INT NOT NULL,
  `Body` TEXT NOT NULL,
  `CreatedAt` DATETIME NOT NULL,
  `DeletedAt` DATETIME,
  PRIMARY KEY (`UserID`,`PostNumber`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  CHECK (TRIM(Body) <> ''),
  CHECK (DeletedAt IS NULL OR DeletedAt >= CreatedAt)
);

CREATE TABLE `COMMENT` (
  `UserID` INT NOT NULL,
  `CommentNumber` INT NOT NULL,
  `PostOwnerUserID` INT NOT NULL,
  `PostNumber` INT NOT NULL,
  `ParentCommentUserID` INT,
  `ParentCommentNumber` INT,
  `Body` TEXT NOT NULL,
  `CreatedAt` DATETIME NOT NULL,
  `DeletedAt` DATETIME,
  PRIMARY KEY (`UserID`,`CommentNumber`),
  FOREIGN KEY (`UserID`) REFERENCES `USER` (`UserID`),
  FOREIGN KEY (`PostOwnerUserID`,`PostNumber`) REFERENCES `SOCIAL_POST` (`UserID`,`PostNumber`),
  FOREIGN KEY (`ParentCommentUserID`,`ParentCommentNumber`) REFERENCES `COMMENT` (`UserID`,`CommentNumber`),
  CHECK ((`ParentCommentUserID` IS NULL AND `ParentCommentNumber` IS NULL) OR (`ParentCommentUserID` IS NOT NULL AND `ParentCommentNumber` IS NOT NULL)),
  CHECK (TRIM(Body) <> ''),
  CHECK (DeletedAt IS NULL OR DeletedAt >= CreatedAt)
);

CREATE TABLE `MANAGES_POST` (
  `AdminUserID` INT NOT NULL,
  `PostOwnerUserID` INT NOT NULL,
  `PostNumber` INT NOT NULL,
  PRIMARY KEY (`AdminUserID`,`PostOwnerUserID`,`PostNumber`),
  FOREIGN KEY (`AdminUserID`) REFERENCES `ADMIN` (`UserID`),
  FOREIGN KEY (`PostOwnerUserID`,`PostNumber`) REFERENCES `SOCIAL_POST` (`UserID`,`PostNumber`)
);

CREATE TABLE `MANAGES_COMMENT` (
  `AdminUserID` INT NOT NULL,
  `CommentOwnerUserID` INT NOT NULL,
  `CommentNumber` INT NOT NULL,
  PRIMARY KEY (`AdminUserID`,`CommentOwnerUserID`,`CommentNumber`),
  FOREIGN KEY (`AdminUserID`) REFERENCES `ADMIN` (`UserID`),
  FOREIGN KEY (`CommentOwnerUserID`,`CommentNumber`) REFERENCES `COMMENT` (`UserID`,`CommentNumber`)
);
