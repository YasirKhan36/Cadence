-- Cadence queries (MySQL 8+). Run schema.sql, then seed.sql, then this file.
USE cadence;

-- Example filters use user 1, session 2, and November 2026. Adjust to match seed.sql.
-- Backend calls should use bound parameters and the signed-in user ID.

-- 1.1: Register account.
-- The backend hashes the password before this runs.
INSERT INTO `USER` (`Username`, `Password_Hash`, `Birth_Date`)
VALUES ('jordan_swims', 'hashed_pw_jordan', '2004-06-21');

-- 1.2: Sign in. The backend checks the password against the stored hash.
SELECT `UserID`, `Username`, `Password_Hash`
FROM `USER`
WHERE `Username` = 'maya_k';

-- 1.3: View profile, with a count of completed sessions.
SELECT
    u.`Username`,
    u.`Birth_Date`,
    COUNT(s.`SessionNumber`) AS `CompletedSessions`
FROM `USER` AS u
LEFT JOIN `WORKOUT_SESSION` AS s
    ON s.`UserID` = u.`UserID`
   AND s.`Is_Completed` = TRUE
WHERE u.`UserID` = 1
GROUP BY u.`UserID`, u.`Username`, u.`Birth_Date`;

-- 1.3: Edit profile.
UPDATE `USER`
SET `Username` = 'maya_runs'
WHERE `UserID` = 1;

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

-- 2.2: Latest 10 community posts, excluding deleted posts.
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
LIMIT 10;

-- 2.3: Publish a post. Post numbers count up separately for each user.
INSERT INTO `SOCIAL_POST` (`UserID`, `PostNumber`, `Body`, `CreatedAt`)
SELECT 1, COALESCE(MAX(`PostNumber`), 0) + 1, 'New 5k PR this morning', NOW()
FROM `SOCIAL_POST`
WHERE `UserID` = 1;

-- 2.4: Comment thread for a post, oldest first.
-- Replies point to their parent comment so the frontend can nest them.
-- Removed comments display as '[removed]' so their replies stay visible.
SELECT
    c.`UserID`,
    c.`CommentNumber`,
    u.`Username`,
    c.`ParentCommentUserID`,
    c.`ParentCommentNumber`,
    CASE WHEN c.`DeletedAt` IS NULL THEN c.`Body` ELSE '[removed]' END AS `Body`,
    c.`CreatedAt`
FROM `COMMENT` AS c
JOIN `SOCIAL_POST` AS p
    ON p.`UserID` = c.`PostOwnerUserID`
   AND p.`PostNumber` = c.`PostNumber`
JOIN `USER` AS u ON u.`UserID` = c.`UserID`
WHERE c.`PostOwnerUserID` = 1
  AND c.`PostNumber` = 1
  AND p.`DeletedAt` IS NULL
ORDER BY c.`CreatedAt`, c.`UserID`, c.`CommentNumber`;

-- 2.5: Comment on a post.
INSERT INTO `COMMENT` (`UserID`, `CommentNumber`, `PostOwnerUserID`, `PostNumber`, `Body`, `CreatedAt`)
SELECT 2, COALESCE(MAX(`CommentNumber`), 0) + 1, 1, 1, 'what pace were you going?', NOW()
FROM `COMMENT`
WHERE `UserID` = 2;

-- 2.5: Reply to a comment. The parent comment has to be on the same post.
INSERT INTO `COMMENT` (`UserID`, `CommentNumber`, `PostOwnerUserID`, `PostNumber`, `ParentCommentUserID`, `ParentCommentNumber`, `Body`, `CreatedAt`)
SELECT 1, COALESCE(MAX(`CommentNumber`), 0) + 1, 1, 1, 2, 4, 'around 6 min/km', NOW()
FROM `COMMENT`
WHERE `UserID` = 1;

-- 2.6: Edit own post.
UPDATE `SOCIAL_POST`
SET `Body` = 'Finally ran a full 5k without stopping (30:12)'
WHERE `UserID` = 1
  AND `PostNumber` = 1
  AND `DeletedAt` IS NULL;

-- 2.6: Remove own post. Rows are kept and hidden so admin records still point somewhere.
UPDATE `SOCIAL_POST`
SET `DeletedAt` = NOW()
WHERE `UserID` = 1
  AND `PostNumber` = 2;

-- 2.6: Remove own comment. Replies to it stay visible.
UPDATE `COMMENT`
SET `DeletedAt` = NOW()
WHERE `UserID` = 1
  AND `CommentNumber` = 1;

-- 3 Workout

-- 3.1: Browse exercises.
SELECT `ExerciseID`, `Name`, `Description`
FROM `EXERCISE`
ORDER BY `Name`;

-- 3.2: Set cardio duration.
UPDATE `CARDIO_WORKOUT`
SET `TargetDuration` = 35.00
WHERE `WorkoutID` = 1;

-- 3.3: Set strength reps and weight for one set.
UPDATE `PLANNED_SET`
SET `TargetReps` = 10,
    `TargetWeight` = 55.00
WHERE `WorkoutID` = 2
  AND `SetNumber` = 1;

-- 3.3: Add another set to the end.
INSERT INTO `PLANNED_SET` (`WorkoutID`, `SetNumber`, `TargetReps`, `TargetWeight`)
SELECT 2, COALESCE(MAX(`SetNumber`), 0) + 1, 6, 65.00
FROM `PLANNED_SET`
WHERE `WorkoutID` = 2;

-- 3.4: Create a template. Every template gets its own container first.
INSERT INTO `WORKOUT_CONTAINER` (`Calendar_Color`)
VALUES ('#14B8A6');

INSERT INTO `WORKOUT_TEMPLATE` (`UserID`, `TemplateNumber`, `ContainerID`, `Name`)
SELECT 1, COALESCE(MAX(`TemplateNumber`), 0) + 1, LAST_INSERT_ID(), 'Pull day'
FROM `WORKOUT_TEMPLATE`
WHERE `UserID` = 1;

-- 3.4: List own templates that are not archived.
SELECT `TemplateNumber`, `ContainerID`, `Name`
FROM `WORKOUT_TEMPLATE`
WHERE `UserID` = 1
  AND `ArchivedAt` IS NULL
ORDER BY `Name`;

-- 3.4: Rename a template.
UPDATE `WORKOUT_TEMPLATE`
SET `Name` = 'Upper body A'
WHERE `UserID` = 1
  AND `TemplateNumber` = 1;

-- 3.4: Create a new strength workout with its planned sets.
INSERT INTO `WORKOUT` (`UserID`, `Name`, `Description`)
VALUES (1, 'Bench volume', 'Lighter weight, more reps.');

INSERT INTO `STRENGTH_WORKOUT` (`WorkoutID`, `ExerciseID`)
VALUES (LAST_INSERT_ID(), 4);

INSERT INTO `PLANNED_SET` (`WorkoutID`, `SetNumber`, `TargetReps`, `TargetWeight`)
VALUES (LAST_INSERT_ID(), 1, 12, 45.00),
       (LAST_INSERT_ID(), 2, 12, 45.00);

-- 3.4: Create a new cardio workout.
INSERT INTO `WORKOUT` (`UserID`, `Name`, `Description`)
VALUES (1, 'Pool laps', 'Easy pace, 20 laps.');

INSERT INTO `CARDIO_WORKOUT` (`WorkoutID`, `Type`, `TargetDuration`, `ExerciseID`)
VALUES (LAST_INSERT_ID(), 'Swim', 25.00, 3);

-- 3.5: Add, reorder or remove exercises.
-- Run these examples in order after seed.sql. Container 1 is Maya's template.
-- CONTAINS links a configured WORKOUT to a template; its subtype links to EXERCISE.
-- 3.5 (add): Append Squats (workout 3) after Bench and Easy 5k, at position 3.
INSERT INTO `CONTAINS` (`ContainerID`, `WorkoutID`, `WorkoutOrder`)
SELECT 1, 3, COALESCE(MAX(`WorkoutOrder`), 0) + 1
FROM `CONTAINS`
WHERE `ContainerID` = 1;

-- 3.5 (reorder): Swap Easy 5k and Bench; leave Squats in position 3.
-- Each update must preserve UNIQUE (ContainerID, WorkoutOrder) and positive orders.
-- Group the swap in a transaction so it commits as one change.
START TRANSACTION;

-- Park Bench at unused position 4 to free position 1.
UPDATE `CONTAINS`
SET `WorkoutOrder` = 4
WHERE `ContainerID` = 1
  AND `WorkoutID` = 2;

-- Move Easy 5k from position 2 to position 1.
UPDATE `CONTAINS`
SET `WorkoutOrder` = 1
WHERE `ContainerID` = 1
  AND `WorkoutID` = 1;

-- Move Bench from its temporary position to the now-free position 2.
UPDATE `CONTAINS`
SET `WorkoutOrder` = 2
WHERE `ContainerID` = 1
  AND `WorkoutID` = 2;

COMMIT;

-- 3.5 (remove): Unlink Squats from this template; keep its workout and planned sets.
-- Its use in session container 4 is also preserved. Removing the last item leaves no gap.
DELETE FROM `CONTAINS`
WHERE `ContainerID` = 1
  AND `WorkoutID` = 3;

-- 3.5 (verify): The template now lists Easy 5k first and Bench second.
SELECT c.`WorkoutOrder`, w.`WorkoutID`, w.`Name`
FROM `CONTAINS` AS c
JOIN `WORKOUT` AS w ON w.`WorkoutID` = c.`WorkoutID`
WHERE c.`ContainerID` = 1
ORDER BY c.`WorkoutOrder`;

-- 3.6: Archive a template. Sessions already using it keep working.
UPDATE `WORKOUT_TEMPLATE`
SET `ArchivedAt` = NOW()
WHERE `UserID` = 2
  AND `TemplateNumber` = 1;

-- 4 Calendar

-- 4.1: Calendar sessions for the selected date range.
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
LEFT JOIN `CONTAINS` AS c ON c.`ContainerID` = s.`ContainerID`
LEFT JOIN `WORKOUT` AS w ON w.`WorkoutID` = c.`WorkoutID`
WHERE s.`UserID` = 1
  AND s.`Date` >= '2026-11-01'
  AND s.`Date` < '2026-12-01'
ORDER BY s.`Date`, s.`Start_Time` IS NULL, s.`Start_Time`;

-- 4.2: Create period. Period numbers count up separately for each user.
INSERT INTO `TRAINING_PERIOD` (
  `UserID`,
  `PeriodNumber`,
  `StartDate`,
  `EndDate`,
  `Calendar_Color`,
  `ParentPeriodOwnerUserID`,
  `ParentPeriodNumber`,
  `Name`
)
SELECT 1, COALESCE(MAX(`PeriodNumber`), 0) + 1, '2026-12-01', '2026-12-14', '#14B8A6', NULL, NULL, 'Deload'
FROM `TRAINING_PERIOD`
WHERE `UserID` = 1;

-- 4.2: Move period to new dates
UPDATE `TRAINING_PERIOD`
SET `StartDate` = '2026-11-16',
  `EndDate` = '2026-11-30'
WHERE `UserID` = 1
  AND `PeriodNumber` = 2;

-- 4.2: Delete period
-- Sessions and child periods are unlinked first, not deleted.
UPDATE `WORKOUT_SESSION`
SET `PeriodOwnerUserID` = NULL,
  `PeriodNumber` = NULL
WHERE `PeriodOwnerUserID` = 1
  AND `PeriodNumber` = 1;

UPDATE `TRAINING_PERIOD`
SET `ParentPeriodOwnerUserID` = NULL,
  `ParentPeriodNumber` = NULL
WHERE `ParentPeriodOwnerUserID` = 1
  AND `ParentPeriodNumber` = 1;

DELETE FROM `TRAINING_PERIOD`
WHERE `UserID` = 1
  AND `PeriodNumber` = 1;

-- 4.2: Rename period
UPDATE `TRAINING_PERIOD`
SET `Name` = 'Strength block'
WHERE `UserID` = 1
  AND `PeriodNumber` = 2;

-- 4.2: Edit period details
UPDATE `TRAINING_PERIOD`
SET `UserID` = 1,
  `PeriodNumber` = 2,
  `StartDate` = '2026-11-16',
  `EndDate` = '2026-11-30',
  `Calendar_Color` = '#EC4899',
  `ParentPeriodOwnerUserID` = NULL,
  `ParentPeriodNumber` = NULL,
  `Name` = 'Strength block'
WHERE `UserID` = 1
  AND `PeriodNumber` = 2;

-- 4.3: Move workout session to new date.
UPDATE `WORKOUT_SESSION`
SET `Date` = '2026-11-19'
WHERE `UserID` = 1
  AND `SessionNumber` = 2;

-- 4.3: Delete a session, and its corresponding container.
-- Deleting the container cascades to the session, its CONTAINS rows, and its USES rows.
-- Session 1 uses container 3.
DELETE FROM `WORKOUT_CONTAINER`
WHERE `ContainerID` = 3;

-- 4.3: Create an empty session. Workouts are added to its container afterwards.
INSERT INTO `WORKOUT_CONTAINER` (`Calendar_Color`)
VALUES ('#22C55E');

INSERT INTO `WORKOUT_SESSION` (`UserID`, `SessionNumber`, `ContainerID`, `Date`, `Name`, `Start_Time`, `End_Time`, `Is_Completed`, `PeriodOwnerUserID`, `PeriodNumber`)
SELECT 1, COALESCE(MAX(`SessionNumber`), 0) + 1, LAST_INSERT_ID(), '2026-11-22', 'Morning workout', '09:00:00', '10:00:00', FALSE, 1, 2
FROM `WORKOUT_SESSION`
WHERE `UserID` = 1;

-- 4.3: Edit session details
UPDATE `WORKOUT_SESSION`
SET `UserID` = 1,
  `SessionNumber` = 2,
  `ContainerID` = 4,
  `Date` = '2026-11-20',
  `Start_Time` = '18:00:00',
  `End_Time` = '19:00:00',
  `Is_Completed` = FALSE,
  `PeriodOwnerUserID` = 1,
  `PeriodNumber` = 2
WHERE `UserID` = 1
  AND `SessionNumber` = 2;

-- 4.4: Create a workout from a template, scheduled as a new session that uses it.
INSERT INTO `WORKOUT_CONTAINER` (`Calendar_Color`)
VALUES ('#3B82F6');

INSERT INTO `WORKOUT_SESSION` (`UserID`, `SessionNumber`, `ContainerID`, `Date`, `Name`, `Is_Completed`)
SELECT 1, COALESCE(MAX(`SessionNumber`), 0) + 1, LAST_INSERT_ID(), '2026-11-21', 'Upper body', FALSE
FROM `WORKOUT_SESSION`
WHERE `UserID` = 1;

INSERT INTO `USES` (`SessionOwnerUserID`, `SessionNumber`, `TemplateOwnerUserID`, `TemplateNumber`, `TemplateOrder`)
SELECT 1, MAX(`SessionNumber`), 1, 1, 1
FROM `WORKOUT_SESSION`
WHERE `UserID` = 1;

-- 4.4: Remove workout from session container without deleting the shared workout definition.
DELETE FROM `CONTAINS`
WHERE `ContainerID` = 4
  AND `WorkoutID` = 3;

-- 4.5: Session plan, with direct workouts followed by linked templates.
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
      AND s.`SessionNumber` = 2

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
      AND ut.`SessionNumber` = 2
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

-- 4.6: Mark as complete
UPDATE `WORKOUT_SESSION`
SET `Is_Completed` = TRUE
WHERE `UserID` = 1
  AND `SessionNumber` = 2;

-- 5 Moderation

-- 5.1: Verify admin access. No row means the user is not an admin.
SELECT `UserID`, `AdminID`
FROM `ADMIN`
WHERE `UserID` = 3;

-- 5.2: Remove any post.
UPDATE `SOCIAL_POST`
SET `DeletedAt` = NOW()
WHERE `UserID` = 2
  AND `PostNumber` = 3;

-- 5.3: Remove any comment.
UPDATE `COMMENT`
SET `DeletedAt` = NOW()
WHERE `UserID` = 2
  AND `CommentNumber` = 3;

-- 5.4: Record admin action on post.
INSERT INTO `MANAGES_POST` (`AdminUserID`, `PostOwnerUserID`, `PostNumber`)
VALUES (3, 2, 3);

-- 5.5: Record admin action on comment.
INSERT INTO `MANAGES_COMMENT` (`AdminUserID`, `CommentOwnerUserID`, `CommentNumber`)
VALUES (3, 2, 3);
