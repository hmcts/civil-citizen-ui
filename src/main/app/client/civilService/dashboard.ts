import type {AppRequest} from 'common/models/AppRequest';
import {
  CIVIL_SERVICE_DASHBOARD_TASKLIST_URL,
  CIVIL_SERVICE_NOTIFICATION_LIST_URL,
  CIVIL_SERVICE_CREATE_SCENARIO_DASHBOARD_URL,
  CIVIL_SERVICE_RECORD_NOTIFICATION_CLICK_URL,
  CIVIL_SERVICE_UPDATE_TASK_STATUS_URL,
  CIVIL_SERVICE_GA_NOTIFICATION_LIST_URL,
} from '../civilServiceUrls';
import {plainToInstance} from 'class-transformer';
import {DashboardNotificationList} from 'models/dashboard/dashboardNotificationList';
import {Dashboard} from 'models/dashboard/dashboard';
import {DashboardTaskList} from 'models/dashboard/taskList/dashboardTaskList';
import {DashboardTask} from 'models/dashboard/taskList/dashboardTask';
import {CivilServiceDashboardTask} from 'models/dashboard/taskList/civilServiceDashboardTask';
import {DashboardNotification} from 'models/dashboard/dashboardNotification';
import {TaskStatusColor} from 'models/dashboard/taskList/dashboardTaskStatus';
import {executeRequest, logCivilServiceFailure} from 'client/common/civilServiceRequest';
import {normalizeRouteParam, RouteParam} from 'common/utils/routeParamUtils';
import {CivilServiceTransport, authenticatedPut} from './transport';

export function filterDashboardNotificationItems(
  dashboardNotifications: DashboardNotification[],
  req: AppRequest,
): DashboardNotification[] {
  return dashboardNotifications.filter((notification) => {
    const session = req?.session;
    const actionUser = notification?.notificationAction?.createdBy;
    const sessionUser = session.user?.givenName + ' ' + session.user?.familyName;
    const sessionStart = new Date(session.issuedAt * 1000);
    const actionPerformed = notification?.notificationAction?.actionPerformed;
    const actionPerformedTime = new Date(notification?.notificationAction?.createdAt);
    const timeToLive = notification.timeToLive;

    return !(actionUser === sessionUser && actionPerformed === 'Click'
        && (timeToLive === 'Click'
            || (timeToLive === 'Session'
                && sessionStart > actionPerformedTime
            )
        )
    );
  });
}

export async function retrieveNotification(
  transport: CivilServiceTransport<'filterDashboardNotificationItems'>,
  claimId: RouteParam,
  role: string,
  req: AppRequest,
): Promise<DashboardNotificationList> {
  const config = transport.getConfig(req);
  const response = await transport.client.get(CIVIL_SERVICE_NOTIFICATION_LIST_URL.replace(':ccd-case-identifier', normalizeRouteParam(claimId)).replace(':role-type', role), config);
  let dashboardNotificationItems = plainToInstance(DashboardNotification, response.data as DashboardNotification[]);
  dashboardNotificationItems = transport.filterDashboardNotificationItems(dashboardNotificationItems, req);
  return new DashboardNotificationList(dashboardNotificationItems);
}

export async function retrieveGaNotification(
  transport: CivilServiceTransport<'filterDashboardNotificationItems'>,
  appIds: string[],
  role: string,
  req: AppRequest,
): Promise<Map<string, DashboardNotificationList>> {
  const config = transport.getConfig(req);
  const appIdsParam = appIds.join(',');
  const response = await transport.client.get(CIVIL_SERVICE_GA_NOTIFICATION_LIST_URL.replace(':ccd-case-identifiers', appIdsParam).replace(':role-type', role), config);
  const dashboardNotificationItems = plainToInstance(Map<string, DashboardNotification[]>, response.data as Map<string, DashboardNotification[]>);
  const gaNotifications = new Map<string, DashboardNotificationList>();
  dashboardNotificationItems.forEach((value, key) => {
    const dashboardNotificationItems = transport.filterDashboardNotificationItems(value, req);
    gaNotifications.set(key, new DashboardNotificationList(dashboardNotificationItems));
  });

  return gaNotifications;
}

export async function retrieveDashboard(
  transport: CivilServiceTransport,
  claimId: RouteParam,
  role: string,
  req: AppRequest,
): Promise<Dashboard> {
  const config = transport.getConfig(req);
  const response = await transport.client.get(CIVIL_SERVICE_DASHBOARD_TASKLIST_URL.replace(':ccd-case-identifier', normalizeRouteParam(claimId)).replace(':role-type', role), config);
  const taskList = plainToInstance(CivilServiceDashboardTask, response.data as CivilServiceDashboardTask[]);

  const groupedTasks = taskList.reduce((group, task) => {
    const key = `${task.categoryEn}-${task.categoryCy}`;
    const dashboardTask = new DashboardTask(
      task.id,
      task.taskNameEn,
      task.taskNameCy,
      task.currentStatusEn.toString(),
      task.currentStatusCy,
      TaskStatusColor[task.currentStatusEn],
      task.hintTextEn,
      task.hintTextCy,
    );

    if (!group[key]) {
      group[key] = new DashboardTaskList(task.categoryEn, task.categoryCy);
    }
    group[key].tasks.push(dashboardTask);

    return group;
  }, {} as Record<string, DashboardTaskList>);

  const groupedTasksList = Object.values(groupedTasks) as DashboardTaskList[];

  return new Dashboard(groupedTasksList);
}

export async function createDashboard(transport: CivilServiceTransport, req: AppRequest): Promise<void> {
  const redisKey = req?.session?.user?.id;
  const scenarioRef = 'Scenario.AAA6.ClaimIssue.ClaimSubmit.Required';
  await executeRequest(
    () => transport.client.post(
      CIVIL_SERVICE_CREATE_SCENARIO_DASHBOARD_URL.replace(':scenarioRef', scenarioRef).replace(':redisKey', redisKey),
      {params: new Map()},
      transport.getConfig(req),
    ),
    (err) => logCivilServiceFailure('Error when creating dashboard scenario', err),
  );
}

export async function recordClick(transport: CivilServiceTransport, id: string, req: AppRequest): Promise<void> {
  await authenticatedPut(
    transport,
    CIVIL_SERVICE_RECORD_NOTIFICATION_CLICK_URL.replace(':notificationId', id),
    null,
    req,
    (err) => logCivilServiceFailure('Error when recording notification click', err),
  );
}

export async function updateTaskStatus(transport: CivilServiceTransport, taskId: string, req: AppRequest): Promise<void> {
  await authenticatedPut(
    transport,
    CIVIL_SERVICE_UPDATE_TASK_STATUS_URL.replace(':taskItemId', taskId),
    null,
    req,
    (err) => logCivilServiceFailure('Error when updating task status', err),
  );
}
