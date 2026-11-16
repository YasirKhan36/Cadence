-- Cadence queries (MySQL 8+). Run schema.sql first.
USE cadence;

-- Example filters use user 1, session 1, and November 2026. Adjust to match seed.sql.
-- Backend calls should use bound parameters and the signed-in user ID.

-- 2.1: Next unfinished session, starting from today.
-- Sessions without a start time appear after timed sessions on the same day.
SELECT
    s.`SessionNumber`,
    s.`Date`,
    s.`Start_Time`,
    s.`End_Time`,
    wc.`Calendar_Color`
FROM `WORKOUT_SESSION` AS s
JOIN `WORKOUT_CONTAINER` AS wc ON wc.`ContainerID` = s.`ContainerID`
WHERE s.`UserID` = 1
  AND s.`Is_Completed` = FALSE
  AND s.`Date` >= CURRENT_DATE()
ORDER BY s.`Date`, s.`Start_Time` IS NULL, s.`Start_Time`, s.`SessionNumber`
LIMIT 1;

-- 2.2: Latest community posts, excluding deleted posts.
SELECT
    p.`UserID` AS `PostOwnerUserID`,
    p.`PostNumber`,
    u.`Username`,
    p.`Body`,
    p.`CreatedAt`
FROM `SOCIAL_POST` AS p
JOIN `USER` AS u ON u.`UserID` = p.`UserID`
WHERE p.`DeletedAt` IS NULL
ORDER BY p.`CreatedAt` DESC, p.`UserID` DESC, p.`PostNumber` DESC
LIMIT 20;

-- 5.1: Calendar sessions for the selected date range.
SELECT
    s.`SessionNumber`,
    w.`WorkoutID`,
    w.`Name`,
    s.`Date`,
    s.`Start_Time`,
    s.`End_Time`,
    s.`Is_Completed`,
    wc.`Calendar_Color`
FROM `WORKOUT_SESSION` AS s
NATURAL JOIN `WORKOUT_CONTAINER` AS wc
NATURAL JOIN `CONTAINS` AS c
LEFT JOIN `WORKOUT` AS w ON w.`WorkoutID` = c.`WorkoutID`
WHERE s.`UserID` = ?
  AND s.`Date` >= ?
  AND s.`Date` < ?
ORDER BY s.`Date`, s.`Start_Time` IS NULL, s.`Start_Time`;

-- 5.2: Move workout session to new date.
UPDATE `WORKOUT_SESSION`
SET `Date` = ?
WHERE `SessionNumber` = ?;

-- May not work
-- 5.3.1: Delete a session, and its corresponding container.
DELETE `WORKOUT_SESSION`, `WORKOUT_CONTAINER`, `CONTAINS`, `USES`
FROM `WORKOUT_SESSION` 
NATURAL JOIN `WORKOUT_CONTAINER` 
NATURAL JOIN `CONTAINS` 
LEFT JOIN `USES` ON `WORKOUT_SESSION`.`SessionNumber` = `USES`.`SessionNumber`
WHERE `WORKOUT_SESSION`.`SessionNumber` = ?;

-- 5.3.2: Mark as complete
UPDATE `WORKOUT_SESSION`
SET `Is_Completed` = ?
WHERE `SessionNumber` = ?;

-- 5.7.1: Delete period
DELETE FROM `TRAINING_PERIOD`
WHERE `PeriodNumber` = ?;

-- 5.7.2: Rename period
UPDATE `TRAINING_PERIOD`
SET `Name` = ?
WHERE `PeriodNumber` = ?;

-- 5.7.3: Edit period details
UPDATE `TRAINING_PERIOD`
SET `UserID` = ?,
  `PeriodNumber` = ?,
  `StartDate` = ?,
  `EndDate` = ?,
  `Calendar_Color` = ?,
  `ParentPeriodOwnerUserID` = ?,
  `ParentPeriodNumber` = ?,
  `Name` = ?
WHERE `PeriodNumber` = ?;

-- 5.5: Create period
INSERT INTO `TRAINING_PERIOD` (`UserID`,
  `StartDate`,
  `EndDate`,
  `Calendar_Color`,
  `ParentPeriodOwnerUserID`,
  `ParentPeriodNumber`,
  `Name`)
VALUES (?, ?, ?, ?, ?, ?, ?);

-- 5.8.1: Remove workout from session
DELETE `WORKOUT`, `CONTAINS`
FROM `WORKOUT` NATURAL JOIN `CONTAINS` AS w
WHERE w.WorkoutID = ?;

-- 5.8.2: Edit session details
UPDATE `WORKOUT_SESSION`
SET `UserID` = ?,
  `SessionNumber` = ?,
  `ContainerID` = ?,
  `Date` = ?,
  `Start_Time` = ?,
  `End_Time` = ?,
  `Is_Completed` = ?,
  `PeriodOwnerUserID` = ?,
  `PeriodNumber` = ?
WHERE `SessionNumber` = ?;

-- 5.6: Move period to new dates
UPDATE `TRAINING_PERIOD`
SET `StartDate` = ?,
  `EndDate` = ?
WHERE `PeriodNumber` = ?;

-- Session plan, with direct workouts followed by linked templates.
-- Keep repeated workouts from separate sources, including archived templates.
-- Strength workouts have one row per planned set; cardio set fields are NULL.
WITH session_workouts AS (
    SELECT
        c.`WorkoutID`,
        c.`WorkoutOrder`,
        0 AS `TemplateOrder`,
        NULL AS `TemplateNumber`
    FROM `WORKOUT_SESSION` AS s
    JOIN `CONTAINS` AS c ON c.`ContainerID` = s.`ContainerID`
    WHERE s.`UserID` = 1
      AND s.`SessionNumber` = 1

    UNION ALL

    SELECT
        c.`WorkoutID`,
        c.`WorkoutOrder`,
        ut.`TemplateOrder`,
        t.`TemplateNumber`
    FROM `USES` AS ut
    JOIN `WORKOUT_TEMPLATE` AS t
        ON t.`UserID` = ut.`TemplateOwnerUserID`
       AND t.`TemplateNumber` = ut.`TemplateNumber`
    JOIN `CONTAINS` AS c ON c.`ContainerID` = t.`ContainerID`
    WHERE ut.`SessionOwnerUserID` = 1
      AND ut.`SessionNumber` = 1
)
SELECT
    sw.`TemplateNumber`,
    sw.`TemplateOrder`,
    sw.`WorkoutOrder`,
    w.`WorkoutID`,
    w.`Name` AS `WorkoutName`,
    w.`Description`,
    ce.`Name` AS `CardioExerciseName`,
    cw.`Type` AS `CardioType`,
    cw.`TargetDuration`,
    se.`Name` AS `StrengthExerciseName`,
    ps.`SetNumber`,
    ps.`TargetReps`,
    ps.`TargetWeight`
FROM session_workouts AS sw
JOIN `WORKOUT` AS w ON w.`WorkoutID` = sw.`WorkoutID`
LEFT JOIN `CARDIO_WORKOUT` AS cw ON cw.`WorkoutID` = w.`WorkoutID`
LEFT JOIN `EXERCISE` AS ce ON ce.`ExerciseID` = cw.`ExerciseID`
LEFT JOIN `STRENGTH_WORKOUT` AS stw ON stw.`WorkoutID` = w.`WorkoutID`
LEFT JOIN `EXERCISE` AS se ON se.`ExerciseID` = stw.`ExerciseID`
LEFT JOIN `PLANNED_SET` AS ps ON ps.`WorkoutID` = stw.`WorkoutID`
WHERE w.`UserID` = 1
ORDER BY sw.`TemplateOrder`, sw.`WorkoutOrder`, ps.`SetNumber`;
