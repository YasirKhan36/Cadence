-- Cadence test data. Run schema.sql first.
-- Parent tables go first so every foreign key points to an existing row.
USE cadence;

-- Password hashes are bcrypt hashes of the demo password cadence123.
INSERT INTO `USER` (`UserID`, `Username`, `Password_Hash`, `Birth_Date`) VALUES
(1, 'maya_k', '$2b$10$OFx2HQiBnthuMajaLT0El.H.ZqgxcS0zWwinERZBgz9Yavatnw1z6', '2003-04-12'),
(2, 'devlifts', '$2b$10$OFx2HQiBnthuMajaLT0El.H.ZqgxcS0zWwinERZBgz9Yavatnw1z6', '2001-09-30'),
(3, 'sam_admin', '$2b$10$OFx2HQiBnthuMajaLT0El.H.ZqgxcS0zWwinERZBgz9Yavatnw1z6', '1999-01-05');

-- Sam is the only admin.
INSERT INTO `ADMIN` (`UserID`) VALUES
(3);

INSERT INTO `EXERCISE` (`ExerciseID`, `Name`, `Description`) VALUES
(1, 'Running', 'Outdoor or treadmill run.'),
(2, 'Cycling', 'Road or stationary bike.'),
(3, 'Swimming', 'Laps in the pool.'),
(4, 'Bench press', 'Barbell press lying on a flat bench.'),
(5, 'Back squat', 'Barbell squat with the bar on the upper back.'),
(6, 'Deadlift', 'Barbell lift from the floor to standing.');

-- Containers 1-2 belong to templates, 3-5 belong to sessions.
INSERT INTO `WORKOUT_CONTAINER` (`ContainerID`, `Calendar_Color`) VALUES
(1, '#3B82F6'),
(2, '#EF4444'),
(3, '#22C55E'),
(4, '#3B82F6'),
(5, '#F59E0B');

INSERT INTO `WORKOUT` (`WorkoutID`, `UserID`, `Name`, `Description`) VALUES
(1, 1, 'Easy 5k', 'Slow conversational pace.'),
(2, 1, 'Bench', 'Main upper body lift.'),
(3, 1, 'Squats', 'Keep depth consistent.'),
(4, 2, 'Deadlifts', 'Reset between reps.'),
(5, 2, 'Bike commute', 'Ride to campus and back.');

INSERT INTO `CARDIO_WORKOUT` (`WorkoutID`, `Type`, `TargetDuration`, `ExerciseID`) VALUES
(1, 'Run', 30.00, 1),
(5, 'Ride', 45.00, 2);

INSERT INTO `STRENGTH_WORKOUT` (`WorkoutID`, `ExerciseID`) VALUES
(2, 4),
(3, 5),
(4, 6);

INSERT INTO `PLANNED_SET` (`WorkoutID`, `SetNumber`, `TargetReps`, `TargetWeight`) VALUES
(2, 1, 8, 60.00),
(2, 2, 8, 60.00),
(2, 3, 6, 65.00),
(3, 1, 5, 80.00),
(3, 2, 5, 80.00),
(3, 3, 5, 80.00),
(4, 1, 5, 120.00),
(4, 2, 5, 120.00);

-- Period 2 is a two week block inside period 1.
INSERT INTO `TRAINING_PERIOD` (`UserID`, `PeriodNumber`, `StartDate`, `EndDate`, `Calendar_Color`, `ParentPeriodOwnerUserID`, `ParentPeriodNumber`, `Name`) VALUES
(1, 1, '2026-12-01', '2026-12-31', '#A855F7', NULL, NULL, 'Base building'),
(1, 2, '2026-12-16', '2026-12-29', '#EC4899', 1, 1, 'Strength block');

INSERT INTO `WORKOUT_TEMPLATE` (`UserID`, `TemplateNumber`, `ContainerID`, `Name`, `ArchivedAt`) VALUES
(1, 1, 1, 'Upper body', NULL),
(2, 1, 2, 'Leg day', NULL);

INSERT INTO `WORKOUT_SESSION` (`UserID`, `SessionNumber`, `ContainerID`, `Date`, `Name`, `Start_Time`, `End_Time`, `Is_Completed`, `PeriodOwnerUserID`, `PeriodNumber`) VALUES
(1, 1, 3, '2026-12-14', 'Morning 5k', '07:00:00', '07:40:00', TRUE, 1, 1),
(1, 2, 4, '2026-12-18', 'Upper Body + Squats', '18:00:00', '19:00:00', FALSE, 1, 2),
(2, 1, 5, '2026-12-17', 'Leg Day', NULL, NULL, FALSE, NULL, NULL);

-- Seed two exercises in Maya's template to test reordering.
-- Bench starts first, followed by Easy 5k; both workouts belong to Maya (user 1).
-- Squats (workout 3) stays outside this template so the add example can insert it.
INSERT INTO `CONTAINS` (`ContainerID`, `WorkoutID`, `WorkoutOrder`) VALUES
(1, 2, 1),
(1, 1, 2),
(2, 4, 1),
(3, 1, 1),
(4, 3, 1),
(5, 5, 1);

-- Maya's session 2 also pulls in her upper body template, Dev's session uses leg day.
INSERT INTO `USES` (`SessionOwnerUserID`, `SessionNumber`, `TemplateOwnerUserID`, `TemplateNumber`, `TemplateOrder`) VALUES
(1, 2, 1, 1, 1),
(2, 1, 2, 1, 1);

-- Dev's posts 2 and 3 are spam. Sam already removed post 2, post 3 is still up.
INSERT INTO `SOCIAL_POST` (`UserID`, `PostNumber`, `Body`, `CreatedAt`, `DeletedAt`) VALUES
(1, 1, 'Finally ran a full 5k without stopping!', '2026-11-14 08:05:00', NULL),
(2, 1, 'Leg day tomorrow, wish me luck', '2026-11-14 20:10:00', NULL),
(2, 2, 'cheap protein powder at this link', '2026-11-15 10:00:00', '2026-11-15 10:30:00'),
(2, 3, 'cheap protein powder, link in bio', '2026-11-15 11:00:00', NULL);

-- Maya's comment is a reply to Dev's comment. Dev's comments 2 and 3 are spam like his posts.
INSERT INTO `COMMENT` (`UserID`, `CommentNumber`, `PostOwnerUserID`, `PostNumber`, `ParentCommentUserID`, `ParentCommentNumber`, `Body`, `CreatedAt`, `DeletedAt`) VALUES
(2, 1, 1, 1, NULL, NULL, 'nice pace, keep it up', '2026-11-14 09:00:00', NULL),
(1, 1, 1, 1, 2, 1, 'thanks! took a while lol', '2026-11-14 09:20:00', NULL),
(3, 1, 2, 1, NULL, NULL, 'good luck!', '2026-11-14 20:30:00', NULL),
(2, 2, 1, 1, NULL, NULL, 'protein powder link in my bio', '2026-11-15 10:05:00', '2026-11-15 10:30:00'),
(2, 3, 1, 1, NULL, NULL, 'protein powder link in my bio!!', '2026-11-15 11:05:00', NULL);

INSERT INTO `MANAGES_POST` (`AdminUserID`, `PostOwnerUserID`, `PostNumber`) VALUES
(3, 2, 2);

INSERT INTO `MANAGES_COMMENT` (`AdminUserID`, `CommentOwnerUserID`, `CommentNumber`) VALUES
(3, 2, 2);
