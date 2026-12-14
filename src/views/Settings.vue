<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">系统设置</h1>
        <p class="page-desc">外观主题、Logo、导出模板、数据源、备份与版本更新都在这里。</p>
      </div>
    </div>

    <el-tabs v-model="tab" class="settings-tabs">
      <!-- 外观 -->
      <el-tab-pane label="外观与品牌" name="theme">
        <div class="card">
          <div class="card-head"><div class="card-title">主题模式</div></div>
          <div class="card-body">
            <el-radio-group v-model="themeForm.theme" @change="previewTheme">
              <el-radio-button value="auto">跟随系统</el-radio-button>
              <el-radio-button value="light">浅色</el-radio-button>
              <el-radio-button value="dark">深色</el-radio-button>
            </el-radio-group>
            <div class="tiny muted" style="margin-top: 8px">
              选择「跟随系统」时会随操作系统的日夜模式自动切换，无需手动操作。
            </div>

            <el-divider />

            <div class="form-grid" style="max-width: 640px">
              <el-form-item label="系统名称">
                <el-input v-model="themeForm.title" placeholder="LowCode Studio" @change="previewTheme" />
              </el-form-item>
              <el-form-item label="品牌主色">
                <div class="row">
                  <el-color-picker v-model="themeForm.accent" @change="previewTheme" />
                  <span class="mono tiny muted">{{ themeForm.accent }}</span>
                </div>
              </el-form-item>
            </div>
            <el-form-item label="登录页副标题" style="max-width: 640px">
              <el-input v-model="themeForm.loginSubtitle" placeholder="元数据驱动低代码平台" />
            </el-form-item>
            <el-form-item label="Logo（建议 1:1，透明 PNG）">
              <div class="row" style="gap: 14px">
                <FileUploader v-model="themeForm.logo" type="image" />
                <div class="tiny muted">不上传则使用内置字母标识</div>
              </div>
            </el-form-item>
            <el-divider content-position="left"><span class="tiny">登录页左侧</span></el-divider>
            <div class="form-grid" style="max-width: 720px">
              <el-form-item label="主标题（回车换行）">
                <el-input v-model="themeForm.loginHeroTitle" type="textarea" :rows="2" placeholder="配置出业务系统&#10;不用等排期" />
              </el-form-item>
              <el-form-item label="一句话描述">
                <el-input v-model="themeForm.loginHeroDesc" placeholder="数据建模 · 页面编排 · 联动规则" />
              </el-form-item>
            </div>
            <el-form-item label="要点列表（登录页左侧打勾的句子，最多 6 条）">
              <div style="width: 100%; max-width: 720px">
                <div v-for="(p, i) in themeForm.loginPoints" :key="i" class="row" style="gap: 8px; margin-bottom: 8px">
                  <el-input v-model="themeForm.loginPoints[i]" placeholder="例如：15 种字段类型，含图片与附件" />
                  <el-button text type="danger" @click="themeForm.loginPoints.splice(i, 1)">
                    <el-icon><Delete /></el-icon>
                  </el-button>
                </div>
                <el-button size="small" :disabled="themeForm.loginPoints.length >= 6" @click="themeForm.loginPoints.push('')">
                  <el-icon><Plus /></el-icon> 添加要点
                </el-button>
              </div>
            </el-form-item>
            <el-form-item label="装饰光晕（左侧右下角的蓝色光斑）">
              <div class="row" style="gap: 12px; flex-wrap: wrap">
                <el-switch v-model="themeForm.loginGlow" active-text="显示" inactive-text="隐藏" />
                <template v-if="themeForm.loginGlow">
                  <el-color-picker v-model="themeForm.loginGlowColor" />
                  <span class="tiny muted">透明度</span>
                  <el-slider v-model="themeForm.loginGlowOpacity" :min="0" :max="100" :step="5" style="width: 160px" />
                  <span class="tiny mono">{{ themeForm.loginGlowOpacity }}%</span>
                </template>
              </div>
              <div class="tiny muted" style="margin-top: 4px">
                用背景图时如果觉得光斑突兀，可以关掉或调低透明度
              </div>
            </el-form-item>
            <el-form-item label="左侧背景图（可选）">
              <div class="row" style="gap: 14px">
                <FileUploader v-model="themeForm.loginBg" type="image" />
                <div>
                  <div class="tiny muted">不上传则使用内置深色渐变；建议用深色或对比明显的图</div>
                  <el-button v-if="themeForm.loginBg" size="small" text type="danger" @click="themeForm.loginBg = ''">
                    清除背景图
                  </el-button>
                </div>
              </div>
            </el-form-item>

            <el-divider content-position="left"><span class="tiny">登录页演示账号</span></el-divider>
            <div class="panel-row" style="justify-content: flex-start; gap: 10px">
              <el-switch v-model="themeForm.showDemoAccounts" />
              <span class="tiny muted">关闭后登录页不再显示任何演示账号</span>
            </div>
            <el-alert
              type="warning"
              :closable="false"
              show-icon
              title="演示账号会把用户名和密码明文显示在登录页，仅建议在演示 / 试用环境开启。"
              style="margin: 10px 0 12px; max-width: 720px"
            />
            <el-table v-if="themeForm.showDemoAccounts" :data="themeForm.demoAccounts" size="small" style="max-width: 720px">
              <el-table-column label="显示标签" width="150">
                <template #default="{ row }">
                  <el-input v-model="row.label" size="small" placeholder="管理员" />
                </template>
              </el-table-column>
              <el-table-column label="用户名" width="170">
                <template #default="{ row }">
                  <el-input v-model="row.username" size="small" class="mono" placeholder="admin" />
                </template>
              </el-table-column>
              <el-table-column label="密码" width="170">
                <template #default="{ row }">
                  <el-input v-model="row.password" size="small" class="mono" placeholder="留空则不显示密码" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="70" align="right">
                <template #default="{ $index }">
                  <el-button link type="danger" size="small" @click="themeForm.demoAccounts.splice($index, 1)">
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
            <div v-if="themeForm.showDemoAccounts" class="row" style="gap: 8px; margin-top: 10px">
              <el-button size="small" @click="themeForm.demoAccounts.push({ label: '', username: '', password: '' })">
                <el-icon><Plus /></el-icon> 添加一行
              </el-button>
              <el-select
                v-model="importUser"
                filterable
                clearable
                size="small"
                placeholder="从账号列表快速添加"
                style="width: 220px"
                @change="addFromUser"
              >
                <el-option v-for="u in users" :key="u.id" :label="`${u.name}（${u.username}）`" :value="u.username" />
              </el-select>
            </div>

            <div class="row" style="gap: 10px; margin-top: 16px">
              <el-button type="primary" :loading="savingTheme" @click="saveTheme">保存外观设置</el-button>
              <el-button @click="previewLogin">预览登录页</el-button>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <!-- 导出模板 -->
      <el-tab-pane label="导出模板" name="templates">
        <div class="card" style="margin-bottom: 14px">
          <div class="card-head">
            <div class="card-title">
              OnlyOffice 文档服务器
              <span class="card-sub">版式模板在真正的 Excel 里排版，导出/打印直接出 Excel 或 PDF</span>
            </div>
            <div class="row" style="gap: 8px">
              <el-tag v-if="ooInfo.reachable" type="success" size="small" effect="plain">已连接</el-tag>
              <el-tag v-else type="info" size="small" effect="plain">{{ ooInfo.configured ? '未连接' : '未配置' }}</el-tag>
              <el-button size="small" :loading="ooTesting" @click="testOo">测试连接</el-button>
              <el-button size="small" type="primary" :loading="ooSaving" @click="saveOo">保存</el-button>
            </div>
          </div>
          <div class="card-body">
            <div class="form-grid" style="max-width: 980px">
              <el-form-item label="服务地址（浏览器/SDK 用）">
                <el-input v-model="ooForm.url" placeholder="http://127.0.0.1" />
              </el-form-item>
              <el-form-item label="本服务地址（文档服务器回连用）">
                <el-input v-model="ooForm.publicBase" :placeholder="ooInfo.publicBaseDefault || 'http://127.0.0.1:3001'" />
              </el-form-item>
            </div>
            <div class="form-grid" style="max-width: 980px">
              <el-form-item label="JWT 密钥">
                <el-input
                  v-model="ooForm.secret"
                  type="password"
                  show-password
                  :placeholder="ooInfo.hasSecret ? `已设置（${ooInfo.secretMask}），留空表示不修改` : '文档服务器 local.json 里的 secret'"
                />
              </el-form-item>
              <el-form-item label="启用">
                <el-switch v-model="ooForm.enabled" />
              </el-form-item>
            </div>
            <div class="tiny muted">
              <template v-if="ooInfo.reachable">连接正常 · {{ ooInfo.version || '文档服务器已响应' }}</template>
              <template v-else>{{ ooInfo.error || '填好地址与密钥后点「测试连接」' }}</template>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-title">导出模板 <span class="card-sub">定制列、标题、页脚与文件名</span></div>
            <el-button type="primary" size="small" @click="openTemplate(null)">
              <el-icon style="margin-right: 3px"><Plus /></el-icon>新建模板
            </el-button>
          </div>
          <el-table :data="templates" style="width: 100%">
            <el-table-column prop="name" label="模板名称" min-width="160" />
            <el-table-column label="数据表" width="170">
              <template #default="{ row }">
                <span class="mono tiny">{{ row.collection_name }}</span>
              </template>
            </el-table-column>
            <el-table-column label="内容" min-width="240">
              <template #default="{ row }">
                <span class="tiny muted">
                  <template v-if="row.config.layout === 'onlyoffice'">
                    Excel 版式
                    <template v-if="row.xlsx_key"> · 已设计</template>
                    <template v-else> · 还没设计</template>
                    <template v-if="row.config.onePerSheet"> · 每条记录一页</template>
                  </template>
                  <template v-else-if="row.config.layout === 'grid'">
                    <el-tag size="small" type="warning" effect="plain">已弃用</el-tag>
                    格子版式 · {{ row.config.grid?.cols || 0 }} 列
                  </template>
                  <template v-else>
                    {{ (row.config.columns || []).length }} 列
                    <template v-if="row.config.title"> · 标题「{{ row.config.title }}」</template>
                    <template v-if="row.config.footer"> · 含页脚</template>
                  </template>
                </span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="240" align="right">
              <template #default="{ row }">
                <el-button
                  v-if="row.config.layout === 'onlyoffice'"
                  link
                  type="primary"
                  size="small"
                  @click="openDesigner(row)"
                >设计</el-button>
                <el-button
                  v-if="row.config.layout === 'onlyoffice' && row.xlsx_key"
                  link
                  size="small"
                  @click="previewOo(row)"
                >打印预览</el-button>
                <el-button
                  v-if="row.config.layout === 'grid'"
                  link
                  type="warning"
                  size="small"
                  @click="convertRowToExcel(row)"
                >转 Excel</el-button>
                <el-button link type="primary" size="small" @click="openTemplate(row)">编辑</el-button>
                <el-button link type="danger" size="small" @click="removeTemplate(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <el-dialog
          v-model="tmplDlg"
          :title="editingTemplate ? '编辑导出模板' : '新建导出模板'"
          :width="tmplForm.layout === 'grid' ? '1060px' : tmplForm.layout === 'onlyoffice' ? '960px' : '640px'"
          top="6vh"
        >
          <el-form label-position="top">
            <div class="form-grid">
              <el-form-item label="模板名称" required>
                <el-input v-model="tmplForm.name" placeholder="例如：客户外发名单" />
              </el-form-item>
              <el-form-item label="数据表" required>
                <el-select v-model="tmplForm.collection_name" style="width: 100%" @change="onTmplCollection">
                  <el-option v-for="c in collections" :key="c.name" :label="`${c.title}（${c.name}）`" :value="c.name" />
                </el-select>
              </el-form-item>
            </div>
            <el-form-item label="模板类型">
              <el-radio-group v-model="tmplForm.layout">
                <el-radio-button value="onlyoffice">Excel 版式（OnlyOffice）</el-radio-button>
                <el-radio-button value="table">表格（CSV）</el-radio-button>
              </el-radio-group>
              <span class="tiny muted" style="margin-left: 12px">
                <template v-if="tmplForm.layout === 'onlyoffice'">
                  在 OnlyOffice 里像用 Excel 一样排版，导出 Excel / 打印 PDF 都按这个版式出
                </template>
                <template v-else>表格模式：勾选列，导出 CSV / Excel</template>
              </span>
            </el-form-item>

            <!-- Excel 版式：OnlyOffice -->
            <div v-if="tmplForm.layout === 'onlyoffice'" class="oo-panel">
              <div class="oo-panel-main">
                <div style="font-weight: 600; margin-bottom: 6px">版式设计</div>
                <div class="oo-hint">
                  点「保存并设计」打开 Excel 编辑器，合并单元格、边框、字号、列宽都能随便排。
                </div>
                <div class="oo-hint">
                  在格子里写 <code class="mono">{{ fieldTokenHint }}</code> 就取这条记录的值；
                  含占位符的那一行会按记录重复（勾了「每条记录一页」则一条记录一页）。
                </div>
                <div class="row" style="gap: 8px; margin-top: 12px; flex-wrap: wrap">
                  <el-button type="primary" size="small" :loading="designOpening" @click="saveAndDesign">
                    <el-icon style="margin-right: 4px"><Edit /></el-icon>保存并设计
                  </el-button>
                  <el-button v-if="editingTemplate?.xlsx_key" size="small" @click="openDesigner(editingTemplate)">
                    继续设计
                  </el-button>
                  <el-button v-if="editingTemplate?.xlsx_key" size="small" @click="previewOo(editingTemplate)">
                    打印预览
                  </el-button>
                  <el-button v-if="editingTemplate?.xlsx_key" size="small" text @click="downloadTplExcel(editingTemplate)">
                    下载 Excel
                  </el-button>
                  <el-button v-if="editingTemplate" size="small" text :loading="importingXlsx" @click="pickXlsx">
                    导入我的 Excel
                  </el-button>
                  <input ref="xlsxInput" type="file" accept=".xlsx" style="display: none" @change="onXlsxPicked" />
                </div>
                <el-checkbox v-model="tmplForm.onePerSheet" style="margin-top: 10px">
                  每条记录一页（单据/合同用；不勾就是列表，数据行按记录往下排）
                </el-checkbox>
              </div>
              <div class="oo-panel-side">
                <div class="side-title">可用字段 <span class="tiny muted">点一下复制占位符</span></div>
                <div class="oo-token-list">
                  <div v-for="f in tmplFields" :key="f.name" class="oo-token" @click="copyToken(f.name)">
                    {{ f.title }}<span class="mono">{{ fieldTag(f.name) }}</span>
                  </div>
                  <div v-if="!tmplFields.length" class="tiny muted">请先选择数据表</div>
                </div>
                <div class="oo-hint" style="margin-top: 8px">
                  也支持 <code class="mono">{{ tagToday }}</code>、<code class="mono">{{ tagToday7 }}</code> 这类动态日期，
                  关联字段可写 <code class="mono">{{ tagRelation }}</code>
                </div>
              </div>
            </div>

            <div class="form-grid">
              <el-form-item v-if="tmplForm.layout !== 'onlyoffice'" label="标题行（可选）">
                <el-input v-model="tmplForm.title" placeholder="客户名单" />
              </el-form-item>
              <el-form-item label="文件名（可选）"><el-input v-model="tmplForm.fileName" placeholder="客户外发名单" /></el-form-item>
            </div>
            <template v-if="tmplForm.layout !== 'onlyoffice'">
              <el-form-item label="副标题（可选）"><el-input v-model="tmplForm.subtitle" placeholder="仅用于对外沟通" /></el-form-item>
              <el-form-item label="页脚（可选）"><el-input v-model="tmplForm.footer" placeholder="本表由系统自动生成" /></el-form-item>
            </template>
            <el-form-item v-if="tmplForm.layout === 'table'" label="导出列（勾选并调整顺序）">
              <div style="width: 100%">
                <div v-for="(c, i) in tmplForm.columns" :key="c.field" class="tmpl-col">
                  <el-checkbox v-model="c.checked" />
                  <span class="grow">{{ c.title }}</span>
                  <el-input v-model="c.header" size="small" placeholder="表头" style="width: 160px" />
                  <el-button link :disabled="i === 0" @click="moveTmplCol(i, -1)"><el-icon><Top /></el-icon></el-button>
                  <el-button link :disabled="i === tmplForm.columns.length - 1" @click="moveTmplCol(i, 1)">
                    <el-icon><Bottom /></el-icon>
                  </el-button>
                </div>
                <div v-if="!tmplForm.columns.length" class="tiny muted">请先选择数据表</div>
              </div>
            </el-form-item>
            
          </el-form>
          <!-- 格子版式已弃用：老模板只保留导出，编辑请转成 Excel 版式 -->
          <div v-if="tmplForm.layout === 'grid'" class="tpl-grid-section">
            <div class="row" style="justify-content: space-between; margin-bottom: 6px">
              <div class="panel-label">格子版式（已弃用）</div>
              <el-tag size="small" type="warning" effect="plain">已弃用</el-tag>
            </div>
            <div class="oo-hint">
              这个老模板还能照旧导出（Excel / PDF），但逐格编辑器不再维护：想改排版，点下面按钮按现有排版生成一份 Excel，再在 OnlyOffice 里改。
            </div>
            <div class="row" style="gap: 8px; margin-top: 12px; flex-wrap: wrap">
              <el-button v-if="editingTemplate" type="primary" size="small" @click="migrateToExcel">
                转成 Excel 版式
              </el-button>
              <el-button v-if="editingTemplate" size="small" @click="previewSavedTemplate(editingTemplate)">预览现有排版</el-button>
            </div>
          </div>

          <template #footer>
            <el-button @click="tmplDlg = false">取消</el-button>
            <el-button type="primary" @click="saveTemplate">保存</el-button>
          </template>
        </el-dialog>

        <el-dialog v-model="previewDlg" title="模板预览（前 5 条记录）" width="1120px" top="4vh">
          <iframe :srcdoc="previewHtml" class="preview-frame" />
          <template #footer>
            <el-button @click="previewDlg = false">关闭</el-button>
          </template>
        </el-dialog>

        <!-- 设计器抽成了公共组件，页面设计器里也用同一个 -->
        <OoTemplateDesigner
          v-model="designDlg"
          :template="designRow"
          @saved="loadTemplates"
          @reopen="(row) => reopenDesigner(row)"
        />
      </el-tab-pane>

      <!-- 数据源 -->
      <el-tab-pane label="数据源" name="datasource">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="元数据固定存本地 SQLite；业务数据可以放到 MySQL / Oracle。切换后新建的数据表才会使用该数据源。"
          style="margin-bottom: 14px"
        />
        <div class="card">
          <div class="card-head">
            <div class="card-title">数据源列表</div>
            <el-button type="primary" size="small" @click="openDs(null)">
              <el-icon style="margin-right: 3px"><Plus /></el-icon>新增数据源
            </el-button>
          </div>
          <el-table :data="datasources" style="width: 100%">
            <el-table-column label="名称" min-width="180">
              <template #default="{ row }">
                <div style="font-weight: 550">{{ row.title }}</div>
                <div class="tiny mono muted">{{ row.name }}</div>
              </template>
            </el-table-column>
            <el-table-column label="类型" width="120">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ row.type.toUpperCase() }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="连接信息" min-width="240">
              <template #default="{ row }">
                <span class="tiny mono muted">
                  {{ row.type === 'sqlite' ? row.config.file || '默认本地库' : `${row.config.host || ''}:${row.config.port || ''}/${row.config.database || ''}` }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="230" align="right">
              <template #default="{ row }">
                <el-button link size="small" @click="testDs(row)">测试连接</el-button>
                <el-button link type="primary" size="small" @click="openDs(row)">编辑</el-button>
                <el-button link type="danger" size="small" :disabled="row.name === 'default'" @click="removeDs(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <el-dialog v-model="dsDlg" :title="editingDs ? '编辑数据源' : '新增数据源'" width="520px">
          <el-form label-position="top">
            <div class="form-grid">
              <el-form-item label="标识" required>
                <el-input v-model="dsForm.name" :disabled="!!editingDs" placeholder="mysql_main" class="mono" />
              </el-form-item>
              <el-form-item label="显示名称">
                <el-input v-model="dsForm.title" placeholder="生产库" />
              </el-form-item>
            </div>
            <el-form-item label="类型">
              <el-radio-group v-model="dsForm.type">
                <el-radio-button value="sqlite">SQLite</el-radio-button>
                <el-radio-button value="mysql">MySQL</el-radio-button>
                <el-radio-button value="oracle">Oracle</el-radio-button>
              </el-radio-group>
            </el-form-item>
            <template v-if="dsForm.type === 'sqlite'">
              <el-form-item label="数据库文件路径（留空使用内置库）">
                <el-input v-model="dsForm.config.file" placeholder="data/other.db" class="mono" />
              </el-form-item>
            </template>
            <template v-if="dsForm.type === 'mysql'">
              <div class="form-grid">
                <el-form-item label="主机"><el-input v-model="dsForm.config.host" placeholder="127.0.0.1" /></el-form-item>
                <el-form-item label="端口"><el-input v-model="dsForm.config.port" placeholder="3306" /></el-form-item>
              </div>
              <div class="form-grid">
                <el-form-item label="用户"><el-input v-model="dsForm.config.user" /></el-form-item>
                <el-form-item label="密码"><el-input v-model="dsForm.config.password" type="password" show-password /></el-form-item>
              </div>
              <el-form-item label="数据库名"><el-input v-model="dsForm.config.database" /></el-form-item>
            </template>
            <template v-if="dsForm.type === 'oracle'">
              <el-form-item label="连接串 connectString">
                <el-input v-model="dsForm.config.connectString" placeholder="127.0.0.1:1521/ORCLPDB1" class="mono" />
              </el-form-item>
              <div class="form-grid">
                <el-form-item label="用户"><el-input v-model="dsForm.config.user" /></el-form-item>
                <el-form-item label="密码"><el-input v-model="dsForm.config.password" type="password" show-password /></el-form-item>
              </div>
            </template>
            <el-alert
              v-if="dsForm.type !== 'sqlite'"
              type="warning"
              :closable="false"
              show-icon
              :title="`需要先安装驱动：npm i ${dsForm.type === 'mysql' ? 'mysql2' : 'oracledb'}（本机未安装时会提示）`"
            />
          </el-form>
          <template #footer>
            <el-button @click="dsDlg = false">取消</el-button>
            <el-button :loading="dsTesting" @click="testDsForm">测试连接</el-button>
            <el-button type="primary" @click="saveDs">保存</el-button>
          </template>
        </el-dialog>
      </el-tab-pane>

      <!-- 备份 -->
      <el-tab-pane label="备份与恢复" name="backup">
        <div class="backup-grid">
          <div class="card">
            <div class="card-head"><div class="card-title"><el-icon><Download /></el-icon>导出整站备份</div></div>
            <div class="card-body">
              <p class="tiny" style="color: var(--text-2); line-height: 1.8">
                导出全部元数据（数据表、字段、页面、区块、自动化、导出模板、用户、设置）与所有业务记录，生成一个 JSON 文件。
              </p>
              <el-button type="primary" @click="downloadBackup">下载备份文件</el-button>
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div class="card-title"><el-icon><Upload /></el-icon>导入备份</div></div>
            <div class="card-body">
              <p class="tiny" style="color: var(--text-2); line-height: 1.8">
                导入会<strong style="color: #f56c6c">清空现有数据表与页面配置</strong>，再按备份文件重建。建议先导出当前备份。
              </p>
              <input ref="fileInput" type="file" accept="application/json,.json" style="display: none" @change="onImportFile" />
              <el-button type="danger" plain @click="fileInput?.click()">选择备份文件并导入</el-button>
              <div v-if="importResult" class="tiny" style="margin-top: 10px; color: #67c23a">{{ importResult }}</div>
            </div>
          </div>
        </div>

        <div class="card" style="margin-top: 14px">
          <div class="card-head">
            <div class="card-title">
              <el-icon><Files /></el-icon>附件与图片存储
              <span class="card-sub">图片、附件都存在数据库里，备份和恢复一个文件搞定</span>
            </div>
            <div class="row" style="gap: 8px">
              <el-button size="small" :loading="fileBusy" @click="loadFileStats">刷新</el-button>
              <el-button size="small" type="primary" plain :loading="fileBusy" @click="cleanOrphanFiles">清理孤儿文件</el-button>
              <el-button v-if="fileStats.legacy" size="small" :loading="fileBusy" @click="migrateLegacyFiles">
                迁入历史文件（{{ fileStats.legacy }}）
              </el-button>
            </div>
          </div>
          <div class="card-body">
            <div class="tiny" style="color: var(--text-2); line-height: 1.9">
              库内文件 <strong>{{ fileStats.count }}</strong> 个，占用
              <strong>{{ sizeText(fileStats.bytes) }}</strong>。
              删除记录、从字段里移除图片、删字段或删数据表时，对应的文件会一起删掉；
              「清理孤儿文件」会清掉上传了却从没被引用的文件。
            </div>
          </div>
        </div>

      </el-tab-pane>

      <!-- 分享链接 -->
      <el-tab-pane label="分享链接" name="shares">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="分享链接只读、可设有效期。删除或停用后，已经打开的页面会在 10 秒内自动提示失效。"
          style="margin-bottom: 14px"
        />
        <div class="card">
          <div class="card-head">
            <div class="card-title">分享链接 <span class="card-sub">{{ shares.length }} 条</span></div>
            <div class="row" style="gap: 8px">
              <el-button size="small" @click="loadShares">刷新</el-button>
              <el-button type="primary" size="small" @click="openShare(null)">
                <el-icon style="margin-right: 3px"><Plus /></el-icon>新建分享
              </el-button>
            </div>
          </div>
          <el-table :data="shares" style="width: 100%">
            <el-table-column label="页面" min-width="160">
              <template #default="{ row }">
                <div style="font-weight: 550">{{ row.page_title || `#${row.page_id}` }}</div>
                <div class="tiny mono muted">/s/{{ row.token }}</div>
              </template>
            </el-table-column>
            <el-table-column label="有效期" width="210">
              <template #default="{ row }">
                <span class="tiny" :style="{ color: row.expired ? '#f56c6c' : '' }">
                  {{ row.expires_at || '永久有效' }}{{ row.expired ? '（已过期）' : '' }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="!row.enabled ? 'info' : row.expired ? 'warning' : 'success'" effect="plain">
                  {{ !row.enabled ? '已停用' : row.expired ? '已过期' : '生效中' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="created_by" label="创建人" width="110" />
            <el-table-column label="操作" width="260" align="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="copyShare(row)">复制</el-button>
                <el-button link size="small" @click="openShare(row)">改有效期</el-button>
                <el-button link size="small" @click="toggleShare(row)">{{ row.enabled ? '停用' : '启用' }}</el-button>
                <el-button link type="danger" size="small" @click="removeShare(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <el-dialog v-model="shareDlg" :title="editingShare ? '修改有效期' : '新建分享'" width="520px">
          <el-form label-position="top">
            <el-form-item v-if="!editingShare" label="选择页面" required>
              <el-select v-model="shareForm.page_id" placeholder="要分享的页面" style="width: 100%">
                <el-option v-for="p in allPages" :key="p.id" :label="p.title" :value="p.id" />
              </el-select>
            </el-form-item>
            <el-form-item v-else label="页面">
              <el-input :model-value="editingShare.page_title || `#${editingShare.page_id}`" disabled />
            </el-form-item>
            <el-form-item label="有效期">
              <ExpiryPicker v-model="shareForm.expiry" />
            </el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="shareDlg = false">取消</el-button>
            <el-button type="primary" :loading="shareSaving" @click="saveShare">{{ editingShare ? '保存' : '生成链接' }}</el-button>
          </template>
        </el-dialog>
      </el-tab-pane>

      <!-- 服务地址 -->
      <el-tab-pane label="服务地址" name="server">
        <div class="backup-grid">
          <div class="card">
            <div class="card-head">
              <div class="card-title">监听地址与端口</div>
              <el-button size="small" @click="loadServer">重新读取</el-button>
            </div>
            <div class="card-body">
              <el-form label-width="96px">
                <el-form-item label="监听地址">
                  <el-select v-model="serverForm.host" style="width: 300px">
                    <el-option label="0.0.0.0（所有网卡，局域网可访问）" value="0.0.0.0" />
                    <el-option
                      v-for="i in serverInfo.interfaces || []"
                      :key="i.address"
                      :label="`${i.address}（${i.name}）`"
                      :value="i.address"
                    />
                  </el-select>
                </el-form-item>
                <el-form-item label="端口">
                  <el-input-number v-model="serverForm.port" :min="1" :max="65535" controls-position="right" />
                  <span class="tiny muted" style="margin-left: 10px">保存后立即按新地址监听，原地址会断开</span>
                </el-form-item>
              </el-form>

              <el-alert
                v-if="serverInfo.mismatch"
                type="warning"
                :closable="false"
                show-icon
                style="margin-bottom: 12px"
                :title="`配置的端口 ${serverInfo.port} 被其他程序占用，当前实际监听 ${serverInfo.running?.port}`"
                description="把端口改成实际可用的值并保存，或关掉占用端口的程序后重启服务。"
              />

              <div class="server-urls">
                <div class="tiny muted" style="margin-bottom: 6px">
                  当前配置下可访问的地址<template v-if="serverInfo.running"> · 实际监听 {{ serverInfo.running.port }}</template>
                </div>
                <a v-for="u in serverInfo.urls || []" :key="u" :href="u" target="_blank" class="server-url mono">{{ u }}</a>
              </div>

              <div class="row" style="gap: 8px; margin-top: 16px">
                <el-button type="primary" :loading="savingServer" @click="saveServer">保存并切换</el-button>
                <span class="tiny muted">修改后本页会断开，请用新地址重新打开</span>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><div class="card-title">怎么选</div></div>
            <div class="card-body tiny" style="line-height: 2">
              <p style="margin: 0 0 10px">
                <b>0.0.0.0</b>：监听所有网卡，同一局域网的其他电脑可以用 <code class="mono">http://本机IP:端口</code> 访问。
                适合内部分享给同事使用。
              </p>
              <p style="margin: 0 0 10px">
                <b>某个具体 IP</b>：只监听那张网卡，换网络（比如从有线切到无线）时可能需要改回 0.0.0.0。
              </p>
              <p style="margin: 0 0 10px">
                <b>端口</b>：默认 3001。被占用时保存会提示「端口已被占用」，换一个即可。
              </p>
              <p style="margin: 0">
                配置保存在 <code class="mono">data/server.json</code>，删除该文件后重启会重新进入初始化向导。
              </p>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <!-- 版本 -->
      <el-tab-pane label="版本与更新" name="about">
        <div class="backup-grid">
          <div class="card">
            <div class="card-head"><div class="card-title">当前版本</div></div>
            <div class="card-body">
              <div class="info-row"><span>版本号</span><b class="mono">v{{ info.version }}</b></div>
              <div class="info-row"><span>Node</span><span class="mono tiny">{{ info.node }}</span></div>
              <div class="info-row"><span>平台</span><span class="mono tiny">{{ info.platform }}</span></div>
              <div class="info-row"><span>数据库</span><span class="mono tiny" style="word-break: break-all">{{ info.dbFile }}</span></div>
              <div class="info-row"><span>当前提交</span><span class="mono tiny">{{ info.commit || '未初始化为 Git 仓库' }}</span></div>
              <div class="info-row"><span>远程仓库</span>
                <a :href="info.repository" target="_blank" class="tiny" style="word-break: break-all">{{ info.repository }}</a>
              </div>
              <div class="row" style="gap: 8px; margin-top: 14px">
                <el-button :loading="checking" @click="checkUpdate">检查更新</el-button>
                <el-button v-if="updateInfo?.behind" type="primary" :loading="updating" @click="applyUpdate">
                  立即更新
                </el-button>
              </div>
              <div v-if="updateInfo" class="update-box">
                <div class="tiny" style="margin-bottom: 6px">
                  <template v-if="updateInfo.error">检查失败：{{ updateInfo.error }}</template>
                  <template v-else-if="updateInfo.behind">发现新提交（本地 {{ updateInfo.commit }} → 远程 {{ updateInfo.remoteCommit }}）</template>
                  <template v-else>已是最新（远程 {{ updateInfo.remoteCommit || '未知' }}）</template>
                </div>
                <div v-for="c in updateInfo.commits" :key="c.sha" class="commit-row">
                  <span class="mono tiny" style="color: var(--primary)">{{ c.sha }}</span>
                  <span class="tiny grow">{{ c.message }}</span>
                  <span class="tiny muted">{{ (c.date || '').slice(0, 10) }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div class="card-title">更新日志</div></div>
            <div class="card-body">
              <pre class="changelog">{{ changelog }}</pre>
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, inject, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import FileUploader from '../components/FileUploader.vue'
import ExpiryPicker from '../components/ExpiryPicker.vue'
import OoTemplateDesigner from '../components/OoTemplateDesigner.vue'
import { applyTheme } from '../theme.js'

const tab = ref('theme')
const settings = inject('settings', ref({}))
const reloadSettings = inject('reloadSettings', () => {})

/* 外观 */
const themeForm = reactive({
  theme: 'auto',
  accent: '#3b6cf6',
  title: '',
  logo: '',
  loginSubtitle: '',
  loginHeroTitle: '',
  loginHeroDesc: '',
  loginPoints: [],
  loginBg: '',
  loginGlow: true,
  loginGlowColor: '#3b6cf6',
  loginGlowOpacity: 35,
  showDemoAccounts: true,
  demoAccounts: []
})
const users = ref([])
const importUser = ref('')
const savingTheme = ref(false)

/* 服务地址 */
const serverInfo = ref({ host: '', port: 3001, interfaces: [], urls: [] })
const serverForm = reactive({ host: '0.0.0.0', port: 3001 })
const savingServer = ref(false)

async function loadServer() {
  try {
    const data = await api.serverConfig()
    serverInfo.value = data
    serverForm.host = data.host
    serverForm.port = data.port
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function saveServer() {
  savingServer.value = true
  try {
    const res = await api.saveServerConfig({ host: serverForm.host, port: serverForm.port })
    serverInfo.value = { ...serverInfo.value, ...res }
    if (res.switched) {
      await ElMessageBox.alert(
        `服务已切换到 ${res.host}:${res.port}，本页连接已断开。请用新地址打开：\n${res.urls.join('\n')}`,
        '已切换监听地址',
        { confirmButtonText: '用新地址打开', type: 'success' }
      ).catch(() => {})
      if (res.urls?.[0]) window.location.href = res.urls[0]
    } else {
      ElMessage.success('已保存')
      await loadServer()
    }
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    savingServer.value = false
  }
}

function previewTheme() {
  applyTheme({ ...themeForm })
}

function previewLogin() {
  // 已登录时直接打开 /login 会被守卫弹回工作台，带 preview=1 绕过
  window.open('/login?preview=1', '_blank')
}

function addFromUser(username) {
  if (!username) return
  const u = users.value.find((x) => x.username === username)
  if (!u) return
  themeForm.demoAccounts.push({ label: u.role_name || u.name, username: u.username, password: '' })
  importUser.value = ''
}

async function saveTheme() {
  savingTheme.value = true
  try {
    const saved = await api.saveSettings({ ...themeForm })
    Object.assign(settings.value, saved)
    applyTheme(saved)
    ElMessage.success('外观设置已保存')
    reloadSettings()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    savingTheme.value = false
  }
}

/* 模板 */
const collections = ref([])
const templates = ref([])
const tmplDlg = ref(false)
const editingTemplate = ref(null)
const blankGrid = () => ({ cols: 4, rows: [], widths: null, fontSize: 12.5 })
const tmplForm = reactive({
  name: '',
  collection_name: '',
  title: '',
  subtitle: '',
  footer: '',
  fileName: '',
  layout: 'table',
  onePerSheet: false,
  columns: [],
  grid: blankGrid()
})

/* ---------------- 附件存储 ---------------- */
const fileStats = reactive({ count: 0, bytes: 0, legacy: 0, legacyBytes: 0 })
const fileBusy = ref(false)
const sizeText = (n) => {
  const v = Number(n) || 0
  if (v < 1024) return `${v}B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(0)}KB`
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)}MB`
  return `${(v / 1024 / 1024 / 1024).toFixed(2)}GB`
}

async function loadFileStats() {
  try {
    Object.assign(fileStats, await api.filesStats())
  } catch {
    /* 非管理员忽略 */
  }
}

async function cleanOrphanFiles() {
  fileBusy.value = true
  try {
    const res = await api.purgeFiles()
    ElMessage.success(res.message || '已清理')
    await loadFileStats()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    fileBusy.value = false
  }
}

async function migrateLegacyFiles() {
  fileBusy.value = true
  try {
    const res = await api.migrateLegacyFiles()
    ElMessage.success(res.message || '已迁移')
    await loadFileStats()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    fileBusy.value = false
  }
}

/* ---------------- OnlyOffice ---------------- */
const ooInfo = reactive({
  configured: false,
  reachable: false,
  version: '',
  error: '',
  hasSecret: false,
  secretMask: '',
  publicBaseDefault: ''
})
const ooForm = reactive({ url: 'http://127.0.0.1', publicBase: '', secret: '', enabled: true })
const ooSaving = ref(false)
const ooTesting = ref(false)
const designDlg = ref(false)
const ooWrap = ref(null)
const designLoading = ref(false)
const designOpening = ref(false)
const designTitle = ref('')
const designRow = ref(null)
const xlsxInput = ref(null)
const designXlsxInput = ref(null)
const importingXlsx = ref(false)
let designTplRow = null
let skipDesignForceSave = false
/* 设计器里的字段面板 + 预览 */
const designFields = ref([])
const fieldQuery = ref('')
const previewOpen = ref(false)
const previewBusy = ref(false)
const previewSrc = ref('')
const designFieldList = computed(() => {
  const q = fieldQuery.value.trim().toLowerCase()
  const list = designFields.value
  if (!q) return list
  return list.filter((f) => f.title.toLowerCase().includes(q) || f.name.toLowerCase().includes(q))
})
let designTplId = null
let ooEditor = null
let ooScriptPromise = null

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function loadOo() {
  try {
    const info = await api.ooSettings()
    Object.assign(ooInfo, info)
    ooForm.url = info.url || 'http://127.0.0.1'
    ooForm.publicBase = info.publicBase || ''
    ooForm.enabled = info.enabled !== false
    ooForm.secret = ''
    ooInfo.configured = !!info.url
  } catch (e) {
    /* 非管理员看不到，忽略 */
  }
}

async function saveOo() {
  ooSaving.value = true
  try {
    await api.saveOoSettings({
      url: ooForm.url,
      publicBase: ooForm.publicBase,
      enabled: ooForm.enabled,
      secret: ooForm.secret,
      keepSecret: !ooForm.secret
    })
    ooForm.secret = ''
    ooScriptPromise = null
    delete window.DocsAPI
    await loadOo()
    ElMessage.success('OnlyOffice 配置已保存')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    ooSaving.value = false
  }
}

async function testOo() {
  ooTesting.value = true
  try {
    const res = await api.testOnlyOffice()
    res.ok ? ElMessage.success(res.message) : ElMessage.warning(res.message)
    await loadOo()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    ooTesting.value = false
  }
}

function loadOoScript(src) {
  if (window.DocsAPI) return Promise.resolve()
  if (ooScriptPromise) return ooScriptPromise
  ooScriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      ooScriptPromise = null
      reject(new Error('加载 OnlyOffice 脚本失败，检查「服务地址」是否浏览器可访问'))
    }
    document.head.appendChild(s)
  })
  return ooScriptPromise
}

async function openDesigner(row) {
  if (!row?.id) return ElMessage.warning('请先保存模板')
  designRow.value = row
  designDlg.value = true
}

/** 导入后重新打开（换一份新文件） */
async function reopenDesigner(row) {
  designDlg.value = false
  await new Promise((r) => setTimeout(r, 300))
  designRow.value = row
  designDlg.value = true
}
async function saveAndDesign() {
  designOpening.value = true
  try {
    const id = await saveTemplate({ keepOpen: true })
    if (!id) return
    const row = templates.value.find((t) => t.id === id) || { id, name: tmplForm.name }
    tmplDlg.value = false
    await openDesigner(row)
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    designOpening.value = false
  }
}

async function onDesignClosed() {
  const id = designTplId
  if (ooEditor) {
    try {
      ooEditor.destroyEditor()
    } catch {
      /* ignore */
    }
    ooEditor = null
  }
  if (ooWrap.value) ooWrap.value.innerHTML = ''
  designTplId = null
  if (!id) return
  /* 刚导入了新 Excel：旧文档别再存回去，否则会把刚导入的文件覆盖掉 */
  if (skipDesignForceSave) {
    skipDesignForceSave = false
    await loadTemplates()
    return
  }
  const beforeAt = templates.value.find((t) => t.id === id)?.xlsx_at || ''
  try {
    await api.forceSaveTemplate(id)
  } catch {
    /* 文档可能已经关了 */
  }
  /* 等文档服务器回调把 .xlsx 存回来 */
  for (let i = 0; i < 12; i += 1) {
    await sleep(600)
    try {
      const list = await api.templates()
      const now = list.find((t) => t.id === id)
      if (now && now.xlsx_at && now.xlsx_at !== beforeAt) break
    } catch {
      break
    }
  }
  await loadTemplates()
}

function previewOo(row) {
  if (!row?.id) return
  window.open(api.templatePdfUrl(row.id, { limit: 5 }), '_blank')
}

/* ---------------- 设计器内的字段插入 & 预览 ---------------- */

/** 往编辑器当前选中的格子写占位符；拿不到连接器就退回复制 */
async function insertRaw(text) {
  let inserted = false
  try {
    const conn = ooEditor?.createConnector?.()
    if (conn?.callCommand) {
      const fn = new Function(`Api.GetActiveSheet().GetSelection().SetValue(${JSON.stringify(text)});`)
      conn.callCommand(fn)
      inserted = true
    }
  } catch {
    inserted = false
  }
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    /* 浏览器不给剪贴板就算了 */
  }
  ElMessage.success(inserted ? `已写入 ${text}` : `已复制 ${text}，在格子里 Ctrl+V 粘贴`)
}

const insertField = (name) => insertRaw(`{{${name}}}`)

/** 先让文档服务器存一次，再用最新模板出 PDF */
async function refreshPreview() {
  if (!designTplId) return
  previewBusy.value = true
  try {
    const before = (await api.templates()).find((t) => t.id === designTplId)
    await api.forceSaveTemplate(designTplId).catch(() => null)
    let rev = Number(before?.xlsx_rev || 0)
    for (let i = 0; i < 12; i += 1) {
      await sleep(500)
      const now = (await api.templates()).find((t) => t.id === designTplId)
      if (Number(now?.xlsx_rev || 0) > rev) break
    }
    previewSrc.value = `${api.templatePdfUrl(designTplId, { limit: 1 })}&_t=${Date.now()}`
    previewOpen.value = true
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    previewBusy.value = false
  }
}

function openPreviewTab() {
  if (!designTplId) return
  window.open(api.templatePdfUrl(designTplId, { limit: 5 }), '_blank')
}

function downloadTplExcel(row) {
  if (!row?.id) return
  window.open(api.templateFileUrl(row.id), '_blank')
}

/* ---------------- 设计器里直接导入自己的 Excel ---------------- */
function pickDesignXlsx() {
  if (!designTplId) return
  designXlsxInput.value?.click()
}

async function onDesignXlsxPicked(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file || !designTplId) return
  if (!/\.xlsx$/i.test(file.name)) return ElMessage.warning('请选择 .xlsx 文件（.xls 请先另存为 .xlsx）')
  if (file.size > 30 * 1024 * 1024) return ElMessage.warning('模板文件不要超过 30MB')
  const id = designTplId
  importingXlsx.value = true
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result)
      r.onerror = reject
      r.readAsDataURL(file)
    })
    await api.importTemplateXlsx(id, { data: dataUrl, filename: file.name })
    skipDesignForceSave = true
    designDlg.value = false
    await loadTemplates()
    ElMessage.success(`已导入「${file.name}」，正在重新打开…`)
    await sleep(900)
    const fresh = templates.value.find((t) => t.id === id)
    if (fresh) await openDesigner(fresh)
  } catch (err) {
    ElMessage.error(err.message)
  } finally {
    importingXlsx.value = false
  }
}

/** 导入用户自己做好的 .xlsx 当版式 */
function pickXlsx() {
  if (!editingTemplate.value) return ElMessage.warning('请先保存模板')
  xlsxInput.value?.click()
}

async function onXlsxPicked(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!/\.xlsx$/i.test(file.name)) return ElMessage.warning('请选择 .xlsx 文件（.xls 请先另存为 .xlsx）')
  if (file.size > 30 * 1024 * 1024) return ElMessage.warning('模板文件不要超过 30MB')
  importingXlsx.value = true
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result)
      r.onerror = reject
      r.readAsDataURL(file)
    })
    const res = await api.importTemplateXlsx(editingTemplate.value.id, { data: dataUrl, filename: file.name })
    tmplForm.layout = 'onlyoffice'
    await loadTemplates()
    const fresh = templates.value.find((t) => t.id === editingTemplate.value.id)
    if (fresh) editingTemplate.value = fresh
    ElMessage.success(`已导入「${file.name}」${res.sheets?.length > 1 ? `（共 ${res.sheets.length} 个工作表）` : ''}`)
  } catch (err) {
    ElMessage.error(err.message)
  } finally {
    importingXlsx.value = false
  }
}

async function copyToken(name) {  const text = `{{${name}}}`
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(`已复制 ${text}`)
  } catch {
    ElMessage.info(`手动输入：${text}`)
  }
}

/* 版式编辑器 */
const fieldTokenHint = '{{字段}}'
const B = '{'
const E = '}'
const fieldTag = (n) => `${B}${B}${n}${E}${E}`
const tagToday = `${B}${B}today${E}${E}`
const tagToday7 = `${B}${B}today-7d${E}${E}`
const tagRelation = `${B}${B}customer_id.name${E}${E}`
const widthsText = ref('')
const bgColor = ref('')
const fontSize = ref(null)

const curCell = computed(() => {
  const f = focusedCell.value
  if (!f) return null
  const row = tmplForm.grid.rows[f.i]
  return row ? row.cells[f.ci] || null : null
})

function setCell(patch) {
  if (!curCell.value) return
  Object.assign(curCell.value, patch)
}

function toggleCell(key) {
  if (!curCell.value) return
  curCell.value[key] = !curCell.value[key]
}

function clearCellStyle() {
  if (!curCell.value) return
  delete curCell.value.align
  delete curCell.value.bold
  delete curCell.value.size
  delete curCell.value.bg
  delete curCell.value.color
  bgColor.value = ''
  fontSize.value = null
}

/** 把当前格与右边一格合并（colspan +1，删掉右边那格） */
function mergeRight() {
  const f = focusedCell.value
  if (!f) return
  const row = tmplForm.grid.rows[f.i]
  if (!row || row.cells.length <= f.ci + 1) return ElMessage.warning('右边没有可合并的单元格')
  row.cells[f.ci].span = (Number(row.cells[f.ci].span) || 1) + (Number(row.cells[f.ci + 1].span) || 1)
  row.cells.splice(f.ci + 1, 1)
}

/** 拆分：colspan 减 1，后面补一个空格 */
function splitCell() {
  const f = focusedCell.value
  if (!f) return
  const row = tmplForm.grid.rows[f.i]
  const cell = row?.cells[f.ci]
  if (!cell) return
  const span = Number(cell.span) || 1
  if (span <= 1) return ElMessage.warning('该单元格没有合并')
  cell.span = span - 1
  row.cells.splice(f.ci + 1, 0, { text: '' })
}

function onWidthsChange() {
  const arr = widthsText.value
    .split(/[,，\s]+/)
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x) && x > 0)
  tmplForm.grid.widths = arr.length ? arr : null
}
const tmplFields = ref([])
const gridChildFields = ref({})
const openGroups = ref(['__base'])
const focusedCell = ref(null)
const previewDlg = ref(false)
const previewHtml = ref('')

const gridBaseFields = computed(() => tmplFields.value.filter((f) => f.type !== 'relation'))
const gridRelationFields = computed(() => tmplFields.value.filter((f) => f.type === 'relation' && f.relation_target))

function focusCell(i, ci) {
  focusedCell.value = { i, ci }
}

/** 把 {{字段}} 插到当前光标所在单元格 */
function insertToken(token) {
  const rows = tmplForm.grid.rows
  let cell = focusedCell.value
  if (!cell || !rows[cell.i]) {
    const idx = rows.map((r) => r.type).lastIndexOf('data')
    const i = idx >= 0 ? idx : Math.max(rows.length - 1, 0)
    if (!rows[i]) return ElMessage.warning('请先添加一行')
    cell = { i, ci: 0 }
  }
  const row = rows[cell.i]
  const ci = row.type === 'title' || row.type === 'footer' ? 0 : Math.min(cell.ci, tmplForm.grid.cols - 1)
  const cur = row.cells[ci] || ''
  const token2 = `{{${token}}}`
  row.cells[ci] = cur && !cur.endsWith(' ') ? `${cur} ${token2}` : `${cur}${token2}`
}

function cellCountOf(type) {
  return type === 'title' || type === 'footer' ? 1 : tmplForm.grid.cols
}

function cellObj(c) {
  if (c === null || c === undefined) return { text: '' }
  if (typeof c === 'string' || typeof c === 'number') return { text: String(c) }
  return { ...c, text: String(c.text ?? '') }
}

/** 按「已占列数」补齐单元格（考虑合并列），回填版式模板时用 */
function padCells(row, cols) {
  const cells = Array.isArray(row.cells) ? row.cells : []
  let used = 0
  for (const c of cells) used += Math.max(Number(c?.span) || 1, 1)
  while (used < cols) {
    cells.push({ text: '' })
    used += 1
  }
  row.cells = cells
  return row
}

function normalizeRow(row) {
  const n = cellCountOf(row.type)
  const cells = Array.isArray(row.cells) ? row.cells.slice(0, n) : []
  while (cells.length < n) cells.push({ text: '' })
  row.cells = cells.map(cellObj)
}

function normalizeGrid() {
  for (const r of tmplForm.grid.rows) normalizeRow(r)
}

function onGridRowType(r) {
  normalizeRow(r)
}

function addGridRow(type) {
  const row = { type, cells: [] }
  normalizeRow(row)
  tmplForm.grid.rows.push(row)
}

function moveGridRow(i, dir) {
  const j = i + dir
  const arr = tmplForm.grid.rows
  if (j < 0 || j >= arr.length) return
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
}

function fillGridAuto() {
  const fields = tmplFields.value.filter((f) => !['file', 'image', 'json'].includes(f.type)).slice(0, 8)
  if (!fields.length) return ElMessage.warning('请先选择数据表')
  tmplForm.grid.cols = Math.min(fields.length, 6)
  const picked = fields.slice(0, tmplForm.grid.cols)
  const header = { type: 'header', cells: picked.map((f) => ({ text: f.title })) }
  const data = { type: 'data', cells: picked.map((f) => ({ text: `{{${f.name}}}` })) }
  const keep = tmplForm.grid.rows.filter((r) => r.type === 'title' || r.type === 'footer')
  tmplForm.grid.rows = [...keep.filter((r) => r.type === 'title'), header, data, ...keep.filter((r) => r.type === 'footer')]
  ElMessage.success(`已按前 ${picked.length} 个字段生成`)
}

function buildTemplateConfig() {
  const base = {
    layout: tmplForm.layout,
    title: tmplForm.title,
    subtitle: tmplForm.subtitle,
    footer: tmplForm.footer,
    fileName: tmplForm.fileName,
    onePerSheet: !!tmplForm.onePerSheet,
    columns: tmplForm.columns.filter((c) => c.checked).map((c) => ({ field: c.field, title: c.header || c.title }))
  }
  /* 格子数据保留着：切到 Excel 版式时还能拿它生成初始 .xlsx */
  if (tmplForm.layout === 'grid' || tmplForm.grid.rows.length) {
    base.grid = {
      cols: tmplForm.grid.cols,
      fontSize: tmplForm.grid.fontSize || null,
      widths: tmplForm.grid.widths || null,
      rows: tmplForm.grid.rows.map((r) => ({
        type: r.type,
        height: r.height || undefined,
        cells: r.cells.map((c) => ({ ...c }))
      }))
    }
  }
  return base
}

async function previewTemplate() {
  if (!tmplForm.collection_name) return ElMessage.warning('请先选择数据表')
  try {
    const res = await api.previewTemplate({ collection_name: tmplForm.collection_name, config: buildTemplateConfig(), limit: 5 })
    previewHtml.value = res.html
    previewDlg.value = true
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function previewSavedTemplate(row) {
  try {
    const res = await api.previewTemplateById(row.id)
    previewHtml.value = res.html
    previewDlg.value = true
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function loadTmplFields(name) {
  tmplFields.value = name ? await api.fields(name) : []
  gridChildFields.value = {}
  for (const f of tmplFields.value.filter((x) => x.type === 'relation' && x.relation_target)) {
    try {
      gridChildFields.value[f.name] = await api.fields(f.relation_target)
    } catch {
      gridChildFields.value[f.name] = []
    }
  }
}

async function loadTemplates() {
  templates.value = await api.templates()
}

async function openTemplate(row) {
  editingTemplate.value = row
  Object.assign(tmplForm, {
    name: '',
    collection_name: '',
    title: '',
    subtitle: '',
    footer: '',
    fileName: '',
    layout: 'onlyoffice',
    onePerSheet: false,
    columns: [],
    grid: blankGrid()
  })
  focusedCell.value = null
  widthsText.value = ''
  bgColor.value = ''
  fontSize.value = null
  tmplFields.value = []
  gridChildFields.value = {}
  if (row) {
    Object.assign(tmplForm, {
      name: row.name,
      collection_name: row.collection_name,
      title: row.config.title || '',
      subtitle: row.config.subtitle || '',
      footer: row.config.footer || '',
      fileName: row.config.fileName || '',
      layout: ['grid', 'onlyoffice'].includes(row.config.layout) ? row.config.layout : 'table',
      onePerSheet: !!row.config.onePerSheet,
      grid: row.config.grid?.rows?.length
        ? {
            cols: row.config.grid.cols || 4,
            fontSize: row.config.grid.fontSize || 12.5,
            widths: row.config.grid.widths || null,
            rows: row.config.grid.rows.map((r) =>
              padCells(
                {
                  type: r.type,
                  height: r.height || undefined,
                  cells: (r.cells || []).map(cellObj)
                },
                row.config.grid.cols || 4
              )
            )
          }
        : blankGrid(),
      columns: []
    })
    widthsText.value = Array.isArray(row.config.grid?.widths) ? row.config.grid.widths.join(',') : ''
    await loadTmplFields(row.collection_name)
    const fields = await api.fields(row.collection_name)
    const picked = row.config.columns || []
    tmplForm.columns = fields.map((f) => {
      const p = picked.find((x) => x.field === f.name)
      return { field: f.name, title: f.title, header: p?.title || f.title, checked: !!p }
    })
  }
  tmplDlg.value = true
}

async function onTmplCollection(name) {
  const fields = await api.fields(name)
  tmplForm.columns = fields.map((f) => ({ field: f.name, title: f.title, header: f.title, checked: true }))
  await loadTmplFields(name)
  if (!tmplForm.grid.rows.length) {
    tmplForm.grid.cols = 4
    tmplForm.grid.rows = [
      { type: 'title', cells: [{ text: tmplForm.title || '' }] },
      { type: 'header', cells: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }] },
      { type: 'data', cells: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }] },
      { type: 'footer', cells: [{ text: '打印人：{{created_by}}' }] }
    ]
  }
}

function moveTmplCol(i, dir) {
  const j = i + dir
  if (j < 0 || j >= tmplForm.columns.length) return
  const arr = tmplForm.columns
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
}

async function saveTemplate(opts = {}) {
  if (!tmplForm.name || !tmplForm.collection_name) {
    ElMessage.warning('请填写模板名称并选择数据表')
    return null
  }
  if (tmplForm.layout === 'grid' && !tmplForm.grid.rows.some((r) => r.type === 'data')) {
    ElMessage.warning('版式模板至少要有一行「数据行」，否则导出只有表头')
    return null
  }
  const config = buildTemplateConfig()
  try {
    let id = editingTemplate.value?.id
    if (id) {
      await api.updateTemplate(id, { name: tmplForm.name, collection_name: tmplForm.collection_name, config })
    } else {
      const res = await api.createTemplate({ name: tmplForm.name, collection_name: tmplForm.collection_name, config })
      id = res.id
    }
    ElMessage.success('模板已保存')
    await loadTemplates()
    const saved = templates.value.find((t) => t.id === id) || null
    if (saved) editingTemplate.value = saved
    if (!opts.keepOpen) tmplDlg.value = false
    return id
  } catch (e) {
    ElMessage.error(e.message)
    return null
  }
}

/** 列表里一键把老格子模板转成 Excel 版式 */
async function convertRowToExcel(row) {
  try {
    const res = await api.convertTemplateToExcel(row.id)
    await loadTemplates()
    ElMessage.success(`已转成 Excel 版式（rev ${res.rev}），点「设计」继续改`)
  } catch (e) {
    ElMessage.error(e.message)
  }
}

/** 老格子版式一键转成 Excel：先按当前格子生成 .xlsx，再切到 Excel 版式 */
async function migrateToExcel() {
  if (!editingTemplate.value) return ElMessage.warning('请先保存模板')
  try {
    await api.convertTemplateToExcel(editingTemplate.value.id)
    tmplForm.layout = 'onlyoffice'
    await loadTemplates()
    const fresh = templates.value.find((t) => t.id === editingTemplate.value.id)
    if (fresh) editingTemplate.value = fresh
    ElMessage.success('已生成 Excel 版式，接着点「保存并设计」就能继续排版')
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function removeTemplate(row) {  try {
    await ElMessageBox.confirm(`删除导出模板「${row.name}」？`, '删除', { type: 'warning' })
    await api.deleteTemplate(row.id)
    await loadTemplates()
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

/* 数据源 */
const datasources = ref([])
const dsDlg = ref(false)
const editingDs = ref(null)
const dsTesting = ref(false)
const dsForm = reactive({ name: '', title: '', type: 'sqlite', config: { file: 'data/extra.db' } })

async function loadDs() {
  datasources.value = await api.datasources()
}

function openDs(row) {
  editingDs.value = row
  Object.assign(dsForm, {
    name: row?.name || '',
    title: row?.title || '',
    type: row?.type || 'sqlite',
    config: row ? { ...row.config } : { file: 'data/extra.db' }
  })
  dsDlg.value = true
}

async function testDsForm() {
  dsTesting.value = true
  try {
    const res = await api.testDatasource({ name: editingDs.value?.name, type: dsForm.type, config: dsForm.config })
    res.ok ? ElMessage.success(res.message) : ElMessage.error(res.message)
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    dsTesting.value = false
  }
}

async function testDs(row) {
  try {
    const res = await api.testDatasource({ name: row.name, type: row.type, config: row.config })
    res.ok ? ElMessage.success(res.message) : ElMessage.error(res.message)
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function saveDs() {
  try {
    if (editingDs.value) await api.updateDatasource(editingDs.value.name, { title: dsForm.title, type: dsForm.type, config: dsForm.config })
    else await api.createDatasource(dsForm)
    ElMessage.success('数据源已保存')
    dsDlg.value = false
    await loadDs()
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function removeDs(row) {
  try {
    await ElMessageBox.confirm(`删除数据源「${row.title}」？`, '删除', { type: 'warning' })
    await api.deleteDatasource(row.name)
    await loadDs()
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

/* 备份 / 分享 */
const fileInput = ref()
const importResult = ref('')
const shares = ref([])
const allPages = ref([])
const shareDlg = ref(false)
const editingShare = ref(null)
const shareSaving = ref(false)
const shareForm = reactive({ page_id: null, expiry: { hours: 24, expiresAt: '' } })

function downloadBackup() {
  window.open(api.backupExportUrl(), '_blank')
}

async function onImportFile(e) {
  const file = e.target.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const data = JSON.parse(text)
    await ElMessageBox.confirm(
      `将用「${file.name}」覆盖当前系统（${(data.collections || []).length} 张表、${
        Object.values(data.records || {}).reduce((s, r) => s + r.length, 0)
      } 条记录）。此操作不可撤销，确定继续？`,
      '⚠️ 导入备份',
      { type: 'warning', confirmButtonText: '确认覆盖导入' }
    )
    const res = await api.backupImport(data)
    importResult.value = `导入完成：${res.collections} 张表、${res.records} 条记录，请刷新页面`
    ElMessage.success('导入成功')
    await Promise.all([loadTemplates(), loadDs(), loadShares()])
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  } finally {
    e.target.value = ''
  }
}

async function loadShares() {
  shares.value = await api.shares()
}

function openShare(row) {
  editingShare.value = row || null
  shareForm.page_id = row?.page_id || allPages.value[0]?.id || null
  shareForm.expiry = { hours: 24, expiresAt: '' }
  shareDlg.value = true
}

async function saveShare() {
  if (!editingShare.value && !shareForm.page_id) return ElMessage.warning('请选择页面')
  if (shareForm.expiry.expiresAt && new Date(shareForm.expiry.expiresAt.replace(' ', 'T')).getTime() < Date.now()) {
    return ElMessage.warning('到期时间必须晚于现在')
  }
  shareSaving.value = true
  try {
    const payload = shareForm.expiry.expiresAt
      ? { expires_at: shareForm.expiry.expiresAt }
      : { hours: Number(shareForm.expiry.hours) }
    if (editingShare.value) {
      await api.updateShare(editingShare.value.id, payload)
      ElMessage.success('有效期已更新')
    } else {
      const res = await api.createShare({ page_id: shareForm.page_id, ...payload })
      ElMessage.success('链接已生成：' + location.origin + res.url)
    }
    shareDlg.value = false
    await loadShares()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    shareSaving.value = false
  }
}

async function toggleShare(row) {
  try {
    await api.updateShare(row.id, { enabled: !row.enabled })
    ElMessage.success(row.enabled ? '已停用，已打开的页面将失效' : '已启用')
    await loadShares()
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function copyShare(row) {
  const url = `${location.origin}/s/${row.token}`
  try {
    await navigator.clipboard.writeText(url)
    ElMessage.success('链接已复制：' + url)
  } catch {
    ElMessageBox.alert(url, '分享链接', { confirmButtonText: '知道了' })
  }
}

async function removeShare(row) {
  try {
    await ElMessageBox.confirm('删除后该链接立即失效，确定？', '删除分享', { type: 'warning' })
    await api.deleteShare(row.id)
    await loadShares()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

/* 版本 */
const info = ref({})
const changelog = ref('加载中…')
const updateInfo = ref(null)
const checking = ref(false)
const updating = ref(false)

async function checkUpdate() {
  checking.value = true
  try {
    updateInfo.value = await api.checkUpdate()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    checking.value = false
  }
}

async function applyUpdate() {
  try {
    await ElMessageBox.confirm(
      '将执行 git pull 与 npm install。更新前请确保已备份，更新后需要重启服务。',
      '更新代码',
      { type: 'warning' }
    )
    updating.value = true
    const res = await api.applyUpdate()
    ElMessageBox.alert(res.message + '\n\n' + res.output.slice(-800), '更新完成', { confirmButtonText: '知道了' })
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  } finally {
    updating.value = false
  }
}

onMounted(async () => {
  const [meta, s, tpl, ds, sh, sys, log, us] = await Promise.all([
    api.meta(),
    api.settings(),
    api.templates(),
    api.datasources(),
    api.shares(),
    api.systemInfo(),
    api.changelog(),
    api.users()
  ])
  users.value = us
  collections.value = meta.collections
  allPages.value = meta.pages
  Object.assign(themeForm, {
    ...s,
    loginPoints: Array.isArray(s.loginPoints) ? [...s.loginPoints] : [],
    demoAccounts: Array.isArray(s.demoAccounts) ? s.demoAccounts.map((a) => ({ ...a })) : []
  })
  templates.value = tpl
  datasources.value = ds
  shares.value = sh
  info.value = sys
  changelog.value = log.content
  await loadServer()
  await loadOo()
  await loadFileStats()
})
</script>

<style scoped>
.settings-tabs :deep(.el-tabs__header) { margin-bottom: 16px; }
.backup-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.info-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px dashed var(--line); font-size: 13px; }
.info-row span:first-child { color: var(--text-3); }
.tmpl-col { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px dashed var(--line); }
/* Excel 版式面板 */
.oo-panel {
  display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 18px;
  padding: 16px 18px; margin-bottom: 6px; border: 1px solid var(--line); border-radius: 12px;
  background: var(--panel-2);
}
.oo-hint { font-size: 12px; line-height: 1.95; color: var(--text-3); }
.oo-hint code { font-size: 11.5px; color: var(--text-2); background: var(--panel); padding: 1px 4px; border-radius: 4px; }
.oo-panel-side { border-left: 1px dashed var(--line); padding-left: 18px; }
.oo-token-list { display: flex; flex-wrap: wrap; gap: 6px; max-height: 168px; overflow: auto; margin-top: 8px; }
.oo-token {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 20px;
  border: 1px solid var(--line); background: var(--panel); font-size: 12px; color: var(--text-2); cursor: pointer;
}
.oo-token .mono { font-size: 10.5px; color: var(--text-3); }
.oo-token:hover { border-color: var(--primary); color: var(--primary); background: var(--primary-soft); }
.oo-token:hover .mono { color: var(--primary); }
.oo-host-wrap { position: relative; flex: 1 1 auto; min-width: 0; height: 100%; }
.oo-host { width: 100%; height: 100%; }
.oo-host iframe { width: 100% !important; height: 100% !important; border: 0; }
/* 设计器：左字段 / 中编辑器 / 右预览 */
.oo-design { display: flex; gap: 12px; height: calc(100vh - 172px); }
.oo-fields {
  flex: 0 0 232px; width: 232px; display: flex; flex-direction: column; gap: 8px;
  padding-right: 12px; border-right: 1px dashed var(--line); min-height: 0;
}
.oo-fields-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 12.5px; font-weight: 600; }
.oo-field-list { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 2px; }
.oo-field {
  display: flex; justify-content: space-between; gap: 8px; padding: 5px 8px;
  border-radius: 7px; cursor: pointer; font-size: 12px; color: var(--text-2);
}
.oo-field:hover { background: var(--primary-soft); color: var(--primary); }
.oo-field-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oo-field-tag { font-size: 10.5px; color: var(--text-3); flex: 0 0 auto; }
.oo-field:hover .oo-field-tag { color: var(--primary); }
.oo-fields-foot { border-top: 1px dashed var(--line); padding-top: 8px; }
.oo-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.oo-chip {
  font-size: 11px; padding: 2px 8px; border-radius: 14px; cursor: pointer;
  border: 1px solid var(--line); color: var(--text-2); background: var(--panel);
  font-family: var(--mono);
}
.oo-chip:hover { border-color: var(--primary); color: var(--primary); background: var(--primary-soft); }
.oo-preview {
  flex: 0 0 40%; width: 40%; display: flex; flex-direction: column; gap: 8px;
  padding-left: 12px; border-left: 1px dashed var(--line); min-height: 0;
}
.oo-preview-frame { flex: 1; width: 100%; border: 1px solid var(--line); border-radius: 10px; background: #fff; min-height: 0; }
.oo-loading {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  z-index: 5; font-size: 13px; color: var(--text-3); background: var(--panel);
}
.update-box { margin-top: 14px; padding: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel-2); }
.commit-row { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
.cell-toolbar {
  display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  padding: 8px 10px; margin-bottom: 8px; border-radius: 9px;
  background: var(--primary-soft); border: 1px solid var(--primary-line);
}
.tpl-grid-section { margin-top: 14px; padding-top: 12px; border-top: 1px dashed var(--line); }
.grid-editor { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 14px; width: 100%; }
.grid-main { min-width: 0; }
.grid-rows { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow: auto; padding-right: 2px; }
.grid-row { display: flex; align-items: center; gap: 6px; }
.grid-row .el-input { min-width: 70px; }
.grid-ops { display: flex; gap: 2px; flex: 0 0 auto; }
.grid-side {
  border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; background: var(--panel-2);
  max-height: 420px; display: flex; flex-direction: column;
}
.grid-side :deep(.el-collapse) { border: none; background: transparent; }
.grid-side :deep(.el-collapse-item__header),
.grid-side :deep(.el-collapse-item__wrap) { background: transparent; border-color: var(--line); }
.side-title { font-size: 12.5px; font-weight: 600; margin-bottom: 8px; display: flex; justify-content: space-between; }
.field-chip {
  display: flex; justify-content: space-between; gap: 8px; padding: 5px 8px; border-radius: 7px;
  font-size: 12px; cursor: pointer; color: var(--text-2);
}
.field-chip:hover { background: var(--primary-soft); color: var(--primary); }
.field-chip .mono { font-size: 10.5px; color: var(--text-3); }
.field-chip:hover .mono { color: var(--primary); }
.preview-frame {
  width: 100%; height: 700px; border: 1px solid var(--line); border-radius: 10px; background: #fff;
}
.server-urls { margin-top: 6px; padding: 12px; border: 1px dashed var(--line-strong); border-radius: 10px; background: var(--panel-2); }
.server-url { display: block; font-size: 12.5px; color: var(--primary); text-decoration: none; padding: 3px 0; }
.server-url:hover { text-decoration: underline; }
.changelog {
  font-size: 12px; line-height: 1.8; white-space: pre-wrap; margin: 0; max-height: 420px;
  overflow: auto; color: var(--text-2); font-family: var(--mono);
}
@media (max-width: 1100px) {
  .backup-grid { grid-template-columns: 1fr; }
}
</style>
