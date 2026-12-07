-- Cadence stored procedures (MySQL 8+). Run after schema.sql and seed.sql.
USE cadence;

DROP PROCEDURE IF EXISTS sp_create_template;
DROP PROCEDURE IF EXISTS sp_create_session;
DROP PROCEDURE IF EXISTS sp_create_session_from_template;
DROP PROCEDURE IF EXISTS sp_complete_session;
DROP PROCEDURE IF EXISTS sp_admin_remove_post;
DROP PROCEDURE IF EXISTS sp_admin_remove_comment;

DELIMITER //

-- 3.4: Create a workout template together with its own container.
CREATE PROCEDURE sp_create_template(
  IN p_user_id INT,
  IN p_name VARCHAR(120),
  IN p_color VARCHAR(32)
)
BEGIN
  DECLARE v_user_exists INT DEFAULT 0;
  DECLARE v_container_id INT;
  DECLARE v_template_num INT;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_name IS NULL OR TRIM(p_name) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Template name is required';
  END IF;
  IF p_color IS NULL OR TRIM(p_color) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Calendar color is required';
  END IF;

  START TRANSACTION;

  -- Lock the user row so concurrent creates do not pick the same TemplateNumber.
  SELECT COUNT(*) INTO v_user_exists
  FROM `USER`
  WHERE `UserID` = p_user_id
  FOR UPDATE;

  IF v_user_exists = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User not found';
  END IF;

  INSERT INTO `WORKOUT_CONTAINER` (`Calendar_Color`)
  VALUES (TRIM(p_color));
  SET v_container_id = LAST_INSERT_ID();

  SELECT COALESCE(MAX(`TemplateNumber`), 0) + 1 INTO v_template_num
  FROM `WORKOUT_TEMPLATE`
  WHERE `UserID` = p_user_id;

  INSERT INTO `WORKOUT_TEMPLATE` (`UserID`, `TemplateNumber`, `ContainerID`, `Name`)
  VALUES (p_user_id, v_template_num, v_container_id, TRIM(p_name));

  COMMIT;

  SELECT
    p_user_id AS `UserID`,
    v_template_num AS `TemplateNumber`,
    v_container_id AS `ContainerID`,
    TRIM(p_name) AS `Name`,
    TRIM(p_color) AS `Calendar_Color`;
END //

-- 4.3: Create an empty workout session together with its own container.
CREATE PROCEDURE sp_create_session(
  IN p_user_id INT,
  IN p_date DATE,
  IN p_start_time TIME,
  IN p_end_time TIME,
  IN p_color VARCHAR(32),
  IN p_period_number INT
)
BEGIN
  DECLARE v_user_exists INT DEFAULT 0;
  DECLARE v_period_start DATE;
  DECLARE v_period_end DATE;
  DECLARE v_container_id INT;
  DECLARE v_session_num INT;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_date IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Session date is required';
  END IF;
  IF p_color IS NULL OR TRIM(p_color) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Calendar color is required';
  END IF;
  IF (p_start_time IS NULL) <> (p_end_time IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Start time and end time must both be set or both be empty';
  END IF;
  IF p_start_time IS NOT NULL AND (p_start_time < '00:00:00' OR p_end_time >= '24:00:00' OR p_start_time >= p_end_time) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'End time must be after start time on the same day';
  END IF;

  START TRANSACTION;

  SELECT COUNT(*) INTO v_user_exists
  FROM `USER`
  WHERE `UserID` = p_user_id
  FOR UPDATE;

  IF v_user_exists = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User not found';
  END IF;

  IF p_period_number IS NOT NULL THEN
    SELECT `StartDate`, `EndDate` INTO v_period_start, v_period_end
    FROM `TRAINING_PERIOD`
    WHERE `UserID` = p_user_id
      AND `PeriodNumber` = p_period_number;

    IF v_period_start IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Training period not found';
    END IF;
    IF p_date < v_period_start OR p_date > v_period_end THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Session date must fall within its training period';
    END IF;
  END IF;

  INSERT INTO `WORKOUT_CONTAINER` (`Calendar_Color`)
  VALUES (TRIM(p_color));
  SET v_container_id = LAST_INSERT_ID();

  SELECT COALESCE(MAX(`SessionNumber`), 0) + 1 INTO v_session_num
  FROM `WORKOUT_SESSION`
  WHERE `UserID` = p_user_id;

  INSERT INTO `WORKOUT_SESSION` (
    `UserID`, `SessionNumber`, `ContainerID`, `Date`, `Start_Time`, `End_Time`,
    `Is_Completed`, `PeriodOwnerUserID`, `PeriodNumber`
  )
  VALUES (
    p_user_id, v_session_num, v_container_id, p_date, p_start_time, p_end_time,
    FALSE, IF(p_period_number IS NULL, NULL, p_user_id), p_period_number
  );

  COMMIT;

  SELECT
    p_user_id AS `UserID`,
    v_session_num AS `SessionNumber`,
    v_container_id AS `ContainerID`,
    p_date AS `Date`,
    p_start_time AS `Start_Time`,
    p_end_time AS `End_Time`,
    FALSE AS `Is_Completed`,
    p_period_number AS `PeriodNumber`,
    TRIM(p_color) AS `Calendar_Color`;
END //

-- 4.4: Schedule a new session linked to an active template in one transaction.
CREATE PROCEDURE sp_create_session_from_template(
  IN p_user_id INT,
  IN p_template_number INT,
  IN p_date DATE,
  IN p_start_time TIME,
  IN p_end_time TIME,
  IN p_period_number INT
)
BEGIN
  DECLARE v_user_exists INT DEFAULT 0;
  DECLARE v_template_color VARCHAR(32);
  DECLARE v_template_archived DATETIME;
  DECLARE v_template_found INT DEFAULT 0;
  DECLARE v_period_start DATE;
  DECLARE v_period_end DATE;
  DECLARE v_container_id INT;
  DECLARE v_session_num INT;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_date IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Session date is required';
  END IF;
  IF (p_start_time IS NULL) <> (p_end_time IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Start time and end time must both be set or both be empty';
  END IF;
  IF p_start_time IS NOT NULL AND (p_start_time < '00:00:00' OR p_end_time >= '24:00:00' OR p_start_time >= p_end_time) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'End time must be after start time on the same day';
  END IF;

  START TRANSACTION;

  SELECT COUNT(*) INTO v_user_exists
  FROM `USER`
  WHERE `UserID` = p_user_id
  FOR UPDATE;

  IF v_user_exists = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User not found';
  END IF;

  SELECT COUNT(*), MAX(wc.`Calendar_Color`), MAX(t.`ArchivedAt`)
  INTO v_template_found, v_template_color, v_template_archived
  FROM `WORKOUT_TEMPLATE` AS t
  JOIN `WORKOUT_CONTAINER` AS wc ON wc.`ContainerID` = t.`ContainerID`
  WHERE t.`UserID` = p_user_id
    AND t.`TemplateNumber` = p_template_number;

  IF v_template_found = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Template not found';
  END IF;
  IF v_template_archived IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot schedule a session from an archived template';
  END IF;

  IF p_period_number IS NOT NULL THEN
    SELECT `StartDate`, `EndDate` INTO v_period_start, v_period_end
    FROM `TRAINING_PERIOD`
    WHERE `UserID` = p_user_id
      AND `PeriodNumber` = p_period_number;

    IF v_period_start IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Training period not found';
    END IF;
    IF p_date < v_period_start OR p_date > v_period_end THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Session date must fall within its training period';
    END IF;
  END IF;

  INSERT INTO `WORKOUT_CONTAINER` (`Calendar_Color`)
  VALUES (v_template_color);
  SET v_container_id = LAST_INSERT_ID();

  SELECT COALESCE(MAX(`SessionNumber`), 0) + 1 INTO v_session_num
  FROM `WORKOUT_SESSION`
  WHERE `UserID` = p_user_id;

  INSERT INTO `WORKOUT_SESSION` (
    `UserID`, `SessionNumber`, `ContainerID`, `Date`, `Start_Time`, `End_Time`,
    `Is_Completed`, `PeriodOwnerUserID`, `PeriodNumber`
  )
  VALUES (
    p_user_id, v_session_num, v_container_id, p_date, p_start_time, p_end_time,
    FALSE, IF(p_period_number IS NULL, NULL, p_user_id), p_period_number
  );

  INSERT INTO `USES` (
    `SessionOwnerUserID`, `SessionNumber`, `TemplateOwnerUserID`, `TemplateNumber`, `TemplateOrder`
  )
  VALUES (p_user_id, v_session_num, p_user_id, p_template_number, 1);

  COMMIT;

  SELECT
    p_user_id AS `UserID`,
    v_session_num AS `SessionNumber`,
    v_container_id AS `ContainerID`,
    p_template_number AS `TemplateNumber`,
    p_date AS `Date`,
    p_start_time AS `Start_Time`,
    p_end_time AS `End_Time`,
    FALSE AS `Is_Completed`,
    p_period_number AS `PeriodNumber`,
    v_template_color AS `Calendar_Color`;
END //

-- 4.6: Mark a session complete only if its effective plan is non-empty and valid.
CREATE PROCEDURE sp_complete_session(
  IN p_user_id INT,
  IN p_session_number INT
)
BEGIN
  DECLARE v_container_id INT;
  DECLARE v_uses_count INT DEFAULT 0;
  DECLARE v_workout_count INT DEFAULT 0;
  DECLARE v_missing_sets INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT `ContainerID` INTO v_container_id
  FROM `WORKOUT_SESSION`
  WHERE `UserID` = p_user_id
    AND `SessionNumber` = p_session_number
  FOR UPDATE;

  IF v_container_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Session not found';
  END IF;

  SELECT COUNT(*) INTO v_uses_count
  FROM `USES`
  WHERE `SessionOwnerUserID` = p_user_id
    AND `SessionNumber` = p_session_number;

  -- Check effective workouts from linked templates or from the session container.
  IF v_uses_count > 0 THEN
    SELECT COUNT(*) INTO v_workout_count
    FROM `USES` AS u
    JOIN `WORKOUT_TEMPLATE` AS t
      ON t.`UserID` = u.`TemplateOwnerUserID`
     AND t.`TemplateNumber` = u.`TemplateNumber`
    JOIN `CONTAINS` AS c ON c.`ContainerID` = t.`ContainerID`
    WHERE u.`SessionOwnerUserID` = p_user_id
      AND u.`SessionNumber` = p_session_number;

    SELECT COUNT(*) INTO v_missing_sets
    FROM `USES` AS u
    JOIN `WORKOUT_TEMPLATE` AS t
      ON t.`UserID` = u.`TemplateOwnerUserID`
     AND t.`TemplateNumber` = u.`TemplateNumber`
    JOIN `CONTAINS` AS c ON c.`ContainerID` = t.`ContainerID`
    JOIN `STRENGTH_WORKOUT` AS sw ON sw.`WorkoutID` = c.`WorkoutID`
    WHERE u.`SessionOwnerUserID` = p_user_id
      AND u.`SessionNumber` = p_session_number
      AND NOT EXISTS (
        SELECT 1 FROM `PLANNED_SET` AS ps WHERE ps.`WorkoutID` = sw.`WorkoutID`
      );
  ELSE
    SELECT COUNT(*) INTO v_workout_count
    FROM `CONTAINS`
    WHERE `ContainerID` = v_container_id;

    SELECT COUNT(*) INTO v_missing_sets
    FROM `CONTAINS` AS c
    JOIN `STRENGTH_WORKOUT` AS sw ON sw.`WorkoutID` = c.`WorkoutID`
    WHERE c.`ContainerID` = v_container_id
      AND NOT EXISTS (
        SELECT 1 FROM `PLANNED_SET` AS ps WHERE ps.`WorkoutID` = sw.`WorkoutID`
      );
  END IF;

  IF v_workout_count = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot complete an empty workout session';
  END IF;
  IF v_missing_sets > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Every strength workout needs at least one planned set before completing';
  END IF;

  UPDATE `WORKOUT_SESSION`
  SET `Is_Completed` = TRUE
  WHERE `UserID` = p_user_id
    AND `SessionNumber` = p_session_number;

  COMMIT;

  SELECT
    p_user_id AS `UserID`,
    p_session_number AS `SessionNumber`,
    TRUE AS `Is_Completed`;
END //

-- 5.2 + 5.4: Soft-delete a post as an admin and record the MANAGES_POST association.
CREATE PROCEDURE sp_admin_remove_post(
  IN p_admin_user_id INT,
  IN p_post_owner_id INT,
  IN p_post_number INT
)
BEGIN
  DECLARE v_is_admin INT DEFAULT 0;
  DECLARE v_post_exists INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT COUNT(*) INTO v_is_admin
  FROM `ADMIN`
  WHERE `UserID` = p_admin_user_id
  FOR UPDATE;

  IF v_is_admin = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Admin access required';
  END IF;

  SELECT COUNT(*) INTO v_post_exists
  FROM `SOCIAL_POST`
  WHERE `UserID` = p_post_owner_id
    AND `PostNumber` = p_post_number
    AND `DeletedAt` IS NULL
  FOR UPDATE;

  IF v_post_exists = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Post not found';
  END IF;

  UPDATE `SOCIAL_POST`
  SET `DeletedAt` = GREATEST(NOW(), `CreatedAt`)
  WHERE `UserID` = p_post_owner_id
    AND `PostNumber` = p_post_number
    AND `DeletedAt` IS NULL;

  INSERT IGNORE INTO `MANAGES_POST` (`AdminUserID`, `PostOwnerUserID`, `PostNumber`)
  VALUES (p_admin_user_id, p_post_owner_id, p_post_number);

  COMMIT;

  SELECT
    p_admin_user_id AS `AdminUserID`,
    p_post_owner_id AS `PostOwnerUserID`,
    p_post_number AS `PostNumber`;
END //

-- 5.3 + 5.5: Soft-delete a comment as an admin and record the MANAGES_COMMENT association.
CREATE PROCEDURE sp_admin_remove_comment(
  IN p_admin_user_id INT,
  IN p_comment_owner_id INT,
  IN p_comment_number INT
)
BEGIN
  DECLARE v_is_admin INT DEFAULT 0;
  DECLARE v_comment_exists INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT COUNT(*) INTO v_is_admin
  FROM `ADMIN`
  WHERE `UserID` = p_admin_user_id
  FOR UPDATE;

  IF v_is_admin = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Admin access required';
  END IF;

  SELECT COUNT(*) INTO v_comment_exists
  FROM `COMMENT` AS c
  JOIN `SOCIAL_POST` AS p
    ON p.`UserID` = c.`PostOwnerUserID`
   AND p.`PostNumber` = c.`PostNumber`
  WHERE c.`UserID` = p_comment_owner_id
    AND c.`CommentNumber` = p_comment_number
    AND c.`DeletedAt` IS NULL
    AND p.`DeletedAt` IS NULL
  FOR UPDATE;

  IF v_comment_exists = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Comment not found';
  END IF;

  UPDATE `COMMENT`
  SET `DeletedAt` = GREATEST(NOW(), `CreatedAt`)
  WHERE `UserID` = p_comment_owner_id
    AND `CommentNumber` = p_comment_number
    AND `DeletedAt` IS NULL;

  INSERT IGNORE INTO `MANAGES_COMMENT` (`AdminUserID`, `CommentOwnerUserID`, `CommentNumber`)
  VALUES (p_admin_user_id, p_comment_owner_id, p_comment_number);

  COMMIT;

  SELECT
    p_admin_user_id AS `AdminUserID`,
    p_comment_owner_id AS `CommentOwnerUserID`,
    p_comment_number AS `CommentNumber`;
END //

DELIMITER ;
